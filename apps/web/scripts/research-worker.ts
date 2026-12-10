import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { createHash } from 'node:crypto';
import { hostname } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import {
  generateProductDevelopment,
  getResearchProviderReadiness,
  runCommerceResearch,
  type ResearchCache,
  type ResearchSource,
  type ProductDevelopmentContext,
  type ProductDevelopment as ResearchProductDevelopment,
} from '../lib/commerce-intelligence/research.ts';
import type { ResearchProductCandidate } from '../lib/commerce-intelligence/research.ts';
import type { CommerceAgentOutput } from '../lib/commerce-intelligence/agents.ts';
import type { AgentJson } from '../lib/commerce-intelligence/agents.ts';
import {
  mergeProductDevelopment,
  type ListingPackage,
} from '../lib/commerce-intelligence/product-package.ts';
import { deliverWeeklyCommerceReport } from '../lib/commerce-intelligence/email.ts';
import {
  buildWeeklyCommerceReport,
  type WeeklyCommerceReport,
} from '../lib/commerce-intelligence/reports.ts';
import { getNextWeeklyRun } from '../lib/commerce-intelligence/scheduling.ts';
import type {
  ResearchJobRow,
  WorkerDatabase,
} from '../lib/commerce-intelligence/worker-database.ts';

const workerEnvKeys = new Set([
  'NEXT_PUBLIC_SUPABASE_URL',
  'COMMERCE_SUPABASE_SERVICE_ROLE_KEY',
  'TAVILY_API_KEY',
  'COMMERCE_RESEARCH_PROVIDER',
  'COMMERCE_SEARXNG_URL',
  'COMMERCE_SEARXNG_ENDPOINT',
  'COMMERCE_RESEARCH_WORKER_CONFIGURED',
  'COMMERCE_RESEARCH_WORKER_ENABLED',
  'GROQ_API_KEY',
  'GROQ_MODEL',
  'COMMERCE_SECONDARY_LLM_BASE_URL',
  'COMMERCE_SECONDARY_LLM_API_KEY',
  'COMMERCE_SECONDARY_LLM_MODEL',
  'COMMERCE_EMAIL_SMTP_HOST',
  'COMMERCE_EMAIL_SMTP_PORT',
  'COMMERCE_EMAIL_SMTP_SECURE',
  'COMMERCE_EMAIL_SMTP_USER',
  'COMMERCE_EMAIL_SMTP_PASSWORD',
  'COMMERCE_EMAIL_FROM',
  'COMMERCE_REPORT_EMAIL_TO',
]);

function loadWorkspaceEnvironment() {
  const envPath = resolve(dirname(fileURLToPath(import.meta.url)), '../../../.env');
  try {
    for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const match = /^\s*([^#=\s]+)\s*=\s*(.*)\s*$/.exec(line);
      if (!match || !workerEnvKeys.has(match[1]) || process.env[match[1]]) continue;
      process.env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
}

type ResearchJob = ResearchJobRow;

function sanitizedError(error: unknown) {
  let message = error instanceof Error ? error.message : 'Research execution failed.';
  for (const key of [
    'GROQ_API_KEY',
    'COMMERCE_SECONDARY_LLM_API_KEY',
    'TAVILY_API_KEY',
    'COMMERCE_EMAIL_SMTP_PASSWORD',
    'COMMERCE_EMAIL_SMTP_USER',
    'COMMERCE_EMAIL_FROM',
    'COMMERCE_REPORT_EMAIL_TO',
  ]) {
    const secret = process.env[key];
    if (secret) message = message.replaceAll(secret, '[redacted]');
  }
  return message.replace(/https?:\/\/\S+/g, '[url]').slice(0, 500);
}

function isSchemaError(error: unknown) {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as { code?: string; message?: string };
  return (
    candidate.code === '42P01' ||
    candidate.code === '42703' ||
    candidate.code === 'PGRST202' ||
    candidate.code === 'PGRST204' ||
    candidate.code === 'PGRST205' ||
    /relation .*does not exist|column .* does not exist|could not find the function/i.test(
      candidate.message || '',
    )
  );
}

function sourceEvidence(
  job: ResearchJob,
  source: ResearchSource,
  finding: { claim: string; confidence: number; evidenceType: string },
  agentName: string,
) {
  return {
    owner_id: job.owner_id,
    job_id: job.id,
    product_id: job.product_id,
    source_name: source.title,
    source_url: source.url,
    source_type:
      source.provider === 'tavily'
        ? source.retrievalType === 'extracted'
          ? 'tavily_extraction'
          : 'tavily_search'
        : 'searxng_snippet',
    geography: job.geography,
    observation: finding.claim,
    dedupe_key: createHash('sha256')
      .update(`${agentName}\n${source.url}\n${finding.claim}`)
      .digest('hex'),
    confidence: finding.confidence,
    observed_at: source.retrievedAt,
    research_question: job.research_question,
    verification_status: 'unverified',
    evidence_type: finding.evidenceType,
    metadata: {
      search_query: source.query,
      source_snippet: source.snippet,
      retrieved_content: source.content || source.snippet,
      retrieved_at: source.retrievedAt,
      retrieval_provider: source.provider || 'unknown',
      retrieval_type: source.retrievalType || 'search_snippet',
      provider_request_id: source.requestId || null,
      agent_name: agentName,
    },
  };
}

let lastResearchCacheCleanup = 0;

function createResearchCache(
  supabase: SupabaseClient<WorkerDatabase>,
  ownerId: string,
): ResearchCache {
  return {
    async get(key) {
      const { data, error } = await supabase
        .from('commerce_research_provider_cache')
        .select('payload')
        .eq('owner_id', ownerId)
        .eq('cache_key', key)
        .gt('expires_at', new Date().toISOString())
        .maybeSingle();
      if (error) throw error;
      return data?.payload ?? null;
    },
    async set(key, provider, payload, expiresAt) {
      const serialized = JSON.stringify(payload);
      if (!serialized) throw new Error('Research cache payload could not be serialized.');
      const parsed: unknown = JSON.parse(serialized);
      if (!isAgentJsonRecord(parsed)) {
        throw new Error('Research cache payload is not safe structured JSON.');
      }
      const { error } = await supabase.from('commerce_research_provider_cache').upsert(
        {
          owner_id: ownerId,
          cache_key: key,
          provider,
          payload: parsed,
          expires_at: expiresAt,
        },
        { onConflict: 'owner_id,cache_key' },
      );
      if (error) throw error;

      if (Date.now() - lastResearchCacheCleanup > 60 * 60 * 1000) {
        const { error: cleanupError } = await supabase
          .from('commerce_research_provider_cache')
          .delete()
          .lt('expires_at', new Date().toISOString());
        if (cleanupError) throw cleanupError;
        lastResearchCacheCleanup = Date.now();
      }
    },
  };
}

async function saveAndDeliverWeeklyReport(
  supabase: SupabaseClient<WorkerDatabase>,
  job: ResearchJob,
  report: WeeklyCommerceReport,
) {
  const serialized: unknown = JSON.parse(JSON.stringify(report));
  if (!isAgentJsonRecord(serialized)) {
    throw new Error('Weekly report is not safe structured JSON.');
  }
  const { data: existing, error: existingError } = await supabase
    .from('commerce_research_reports')
    .select('id,delivery_status')
    .eq('job_id', job.id)
    .eq('owner_id', job.owner_id)
    .maybeSingle();
  if (existingError) throw existingError;
  if (existing?.delivery_status === 'sent') return;

  const generatedAt = new Date(report.generatedAt);
  const title = `Weekly Commerce Intelligence Report - ${generatedAt.toLocaleDateString('en-ZA', {
    timeZone: 'Africa/Johannesburg',
  })}`;
  let reportId = existing?.id;
  if (reportId) {
    const { error } = await supabase
      .from('commerce_research_reports')
      .update({
        title,
        report: serialized,
        delivery_status: 'pending',
        delivery_error: null,
        delivered_at: null,
      })
      .eq('id', reportId)
      .eq('owner_id', job.owner_id);
    if (error) throw error;
  } else {
    const { data, error } = await supabase
      .from('commerce_research_reports')
      .insert({
        owner_id: job.owner_id,
        job_id: job.id,
        title,
        report: serialized,
        delivery_status: 'pending',
      })
      .select('id')
      .single();
    if (error) throw error;
    reportId = data.id;
  }

  let deliveryStatus: 'not_configured' | 'sent' | 'failed';
  let deliveryError: string | null = null;
  let deliveredAt: string | null = null;
  try {
    const result = await deliverWeeklyCommerceReport(report);
    deliveryStatus = result;
    if (result === 'sent') deliveredAt = new Date().toISOString();
  } catch (error) {
    deliveryStatus = 'failed';
    deliveryError = sanitizedError(error);
    console.error(
      JSON.stringify({
        event: 'weekly_report_delivery_failed',
        jobId: job.id,
        message: deliveryError,
      }),
    );
  }
  const { error: deliveryUpdateError } = await supabase
    .from('commerce_research_reports')
    .update({
      delivery_status: deliveryStatus,
      delivery_error: deliveryError,
      delivered_at: deliveredAt,
    })
    .eq('id', reportId)
    .eq('owner_id', job.owner_id);
  if (deliveryUpdateError) throw deliveryUpdateError;
}

async function saveAgentEvidence(
  supabase: SupabaseClient<WorkerDatabase>,
  job: ResearchJob,
  sources: ResearchSource[],
  findings: Array<{ sourceIndex: number; claim: string; confidence: number; evidenceType: string }>,
  agentName: string,
) {
  const rows = findings
    .filter((finding) => finding.sourceIndex >= 0 && finding.sourceIndex < sources.length)
    .map((finding) => sourceEvidence(job, sources[finding.sourceIndex], finding, agentName));
  const uniqueRows = [...new Map(rows.map((row) => [row.dedupe_key, row])).values()];
  if (uniqueRows.length === 0) return [];

  const { error: upsertError } = await supabase
    .from('commerce_research_evidence')
    .upsert(uniqueRows, {
      onConflict: 'job_id,dedupe_key',
      ignoreDuplicates: true,
    });
  if (upsertError) throw upsertError;

  const keys = uniqueRows.map((row) => row.dedupe_key);
  const { data, error } = await supabase
    .from('commerce_research_evidence')
    .select('id')
    .eq('job_id', job.id)
    .in('dedupe_key', keys);
  if (error) throw error;
  return (data || []).map((row) => row.id);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isAgentJson(value: unknown): value is AgentJson {
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  ) {
    return true;
  }
  if (Array.isArray(value)) return value.every(isAgentJson);
  if (!isRecord(value)) return false;
  return Object.values(value).every(isAgentJson);
}

function isAgentJsonRecord(value: unknown): value is Record<string, AgentJson> {
  return isRecord(value) && Object.values(value).every(isAgentJson);
}

async function loadProductContext(
  supabase: SupabaseClient<WorkerDatabase>,
  job: ResearchJob,
): Promise<ProductDevelopmentContext | null> {
  if (!job.product_id) return null;
  const { data: baseProduct, error: baseError } = await supabase
    .from('commerce_products')
    .select('name,description,category,market,target_audience,source_url')
    .eq('id', job.product_id)
    .eq('owner_id', job.owner_id)
    .maybeSingle();
  if (baseError) throw baseError;
  if (!baseProduct) return null;

  const { data: details, error: detailsError } = await supabase
    .from('commerce_products')
    .select('specifications,variants')
    .eq('id', job.product_id)
    .eq('owner_id', job.owner_id)
    .maybeSingle();
  if (detailsError && !isSchemaError(detailsError)) throw detailsError;
  return {
    name: baseProduct.name,
    description: baseProduct.description,
    category: baseProduct.category,
    market: baseProduct.market,
    targetAudience: baseProduct.target_audience,
    sourceUrl: baseProduct.source_url,
    specifications: isRecord(details?.specifications) ? details.specifications : null,
    variants: Array.isArray(details?.variants) ? details.variants : null,
  };
}

async function saveDiscoveredProducts(
  supabase: SupabaseClient<WorkerDatabase>,
  job: ResearchJob,
  sources: ResearchSource[],
  candidates: ResearchProductCandidate[],
) {
  if (candidates.length === 0) return [];

  const { data: existingProducts, error: existingError } = await supabase
    .from('commerce_products')
    .select('name')
    .eq('owner_id', job.owner_id)
    .limit(1000);
  if (existingError) throw existingError;
  const existingNames = new Set(
    (existingProducts || []).map((product) => product.name.trim().toLowerCase()),
  );
  const now = new Date().toISOString();
  const rows: Array<{
    owner_id: string;
    name: string;
    description: string;
    category: string | null;
    market: string;
    source_url: string | null;
    target_audience: string;
    lifecycle_status: 'discovered';
    confidence_score: number;
    updated_at: string;
  }> = [];
  const candidatesByName = new Map<string, ResearchProductCandidate>();

  for (const candidate of candidates) {
    const name = candidate.name.trim();
    const normalizedName = name.toLowerCase();
    if (existingNames.has(normalizedName)) continue;
    const source = sources[candidate.sourceIndexes[0]];
    rows.push({
      owner_id: job.owner_id,
      name,
      description: candidate.rationale,
      category: candidate.category.trim() || null,
      market: job.geography,
      source_url: source?.url || null,
      target_audience: candidate.targetAudience,
      lifecycle_status: 'discovered',
      confidence_score: candidate.confidence,
      updated_at: now,
    });
    existingNames.add(normalizedName);
    candidatesByName.set(normalizedName, candidate);
    if (rows.length === 5) break;
  }

  if (rows.length === 0) return [];
  const { data, error } = await supabase.from('commerce_products').insert(rows).select('id,name');
  if (error) throw error;
  const productIds = (data || []).map((product) => product.id);
  const evidenceRows = (data || []).flatMap((product) => {
    const candidate = candidatesByName.get(product.name.trim().toLowerCase());
    const sourceIndex = candidate?.sourceIndexes[0];
    if (!candidate || sourceIndex === undefined || !sources[sourceIndex]) return [];
    const evidence = sourceEvidence(
      job,
      sources[sourceIndex],
      {
        claim: candidate.rationale,
        confidence: candidate.confidence,
        evidenceType: 'demand',
      },
      'product_discovery',
    );
    return [
      {
        ...evidence,
        product_id: product.id,
        dedupe_key: createHash('sha256')
          .update(`product_discovery\n${product.id}\n${candidate.rationale}`)
          .digest('hex'),
      },
    ];
  });
  if (evidenceRows.length > 0) {
    const { error: evidenceError } = await supabase
      .from('commerce_research_evidence')
      .upsert(evidenceRows, {
        onConflict: 'job_id,dedupe_key',
        ignoreDuplicates: true,
      });
    if (evidenceError) throw evidenceError;
  }
  return productIds;
}

async function saveProductDevelopment(
  supabase: SupabaseClient<WorkerDatabase>,
  job: ResearchJob,
  sources: ResearchSource[],
  development: ResearchProductDevelopment,
  listingPackage: ListingPackage,
) {
  if (!job.product_id) return;
  const { data: product, error: productError } = await supabase
    .from('commerce_products')
    .select('id,name,description,category,target_audience,specifications,variants,source_url')
    .eq('id', job.product_id)
    .eq('owner_id', job.owner_id)
    .maybeSingle();
  if (productError) throw productError;
  if (!product) throw new Error('The selected product could not be loaded.');

  const existingSpecifications = isRecord(product.specifications) ? product.specifications : {};
  const specifications = mergeProductDevelopment(
    existingSpecifications,
    development,
    listingPackage,
  );
  const sourceUrl = product.source_url || sources[development.sourceIndexes[0]]?.url || null;
  const { error } = await supabase
    .from('commerce_products')
    .update({
      description: development.description || product.description,
      category: development.listingPackage.category || product.category,
      target_audience: development.targetAudience || product.target_audience,
      specifications,
      variants:
        development.variations.length > 0
          ? development.variations
          : Array.isArray(product.variants)
            ? product.variants
            : [],
      source_url: sourceUrl,
      lifecycle_status: 'research_completed',
      confidence_score: development.confidence,
      updated_at: new Date().toISOString(),
    })
    .eq('id', product.id)
    .eq('owner_id', job.owner_id);
  if (error) throw error;
}

async function processJob(supabase: SupabaseClient<WorkerDatabase>, job: ResearchJob) {
  const { error: interruptedExecutionsError } = await supabase
    .from('commerce_agent_executions')
    .update({
      status: 'failed',
      error_message: 'Execution was interrupted before the worker reclaimed this job.',
      completed_at: new Date().toISOString(),
    })
    .eq('job_id', job.id)
    .eq('status', 'running');
  if (interruptedExecutionsError) throw interruptedExecutionsError;

  const { data: execution, error: createExecutionError } = await supabase
    .from('commerce_agent_executions')
    .insert({
      owner_id: job.owner_id,
      job_id: job.id,
      agent_name: 'market_research',
      status: 'running',
    })
    .select('id')
    .single();
  if (createExecutionError) throw createExecutionError;

  let developmentExecutionId: string | null = null;
  let marketExecutionSucceeded = false;
  try {
    const result = await runCommerceResearch(job.research_question, job.geography, {
      cache: createResearchCache(supabase, job.owner_id),
      includeProductCandidates: !job.product_id,
    });
    const evidenceIds = await saveAgentEvidence(
      supabase,
      job,
      result.sources,
      result.findings,
      'market_research',
    );
    if (!job.product_id) {
      await saveDiscoveredProducts(supabase, job, result.sources, result.productCandidates);
    }

    const marketOutput = {
      summary: result.summary,
      findings: result.findings,
      limitations: result.limitations,
      productCandidates: result.productCandidates,
      searchProvider: result.searchProvider,
      researchUsage: result.researchUsage,
    };
    const { error: marketUpdateError } = await supabase
      .from('commerce_agent_executions')
      .update({
        provider: result.analysisProvider,
        model: result.analysisModel,
        status: 'succeeded',
        input_tokens: result.analysisInputTokens,
        output_tokens: result.analysisOutputTokens,
        output: marketOutput,
        source_evidence_ids: evidenceIds,
        completed_at: new Date().toISOString(),
      })
      .eq('id', execution.id);
    if (marketUpdateError) throw marketUpdateError;
    marketExecutionSucceeded = true;

    let developmentSummary = result.summary;
    let developmentProvider: string | null = null;
    let developmentModel: string | null = null;
    let developmentInputTokens = 0;
    let developmentOutputTokens = 0;
    if (job.product_id) {
      const product = await loadProductContext(supabase, job);
      if (!product) throw new Error('The selected product could not be loaded.');

      const { data: developmentExecution, error: developmentInsertError } = await supabase
        .from('commerce_agent_executions')
        .insert({
          owner_id: job.owner_id,
          job_id: job.id,
          agent_name: 'product_development',
          status: 'running',
          depends_on_execution_id: execution.id,
        })
        .select('id')
        .single();
      if (developmentInsertError) throw developmentInsertError;
      developmentExecutionId = developmentExecution.id;

      const developmentResult = await generateProductDevelopment({
        researchQuestion: job.research_question,
        geography: job.geography,
        sources: result.sources,
        product,
      });
      const development = developmentResult.value;
      await saveProductDevelopment(
        supabase,
        job,
        result.sources,
        development,
        development.listingPackage,
      );
      await saveAgentEvidence(
        supabase,
        job,
        result.sources,
        development.sourceIndexes.map((sourceIndex) => ({
          sourceIndex,
          claim: development.differentiation,
          confidence: development.confidence,
          evidenceType: 'other',
        })),
        'product_development',
      );
      developmentSummary = development.description;
      developmentProvider = developmentResult.provider;
      developmentModel = developmentResult.model;
      developmentInputTokens = developmentResult.inputTokens;
      developmentOutputTokens = developmentResult.outputTokens;

      const { error: developmentUpdateError } = await supabase
        .from('commerce_agent_executions')
        .update({
          provider: developmentProvider,
          model: developmentModel,
          status: 'succeeded',
          input_tokens: developmentInputTokens,
          output_tokens: developmentOutputTokens,
          output: {
            summary: developmentSummary,
            development,
            listingPackage: development.listingPackage,
            missingInformation: development.missingInformation,
            risks: development.risks,
            confidence: development.confidence,
          },
          completed_at: new Date().toISOString(),
        })
        .eq('id', developmentExecutionId);
      if (developmentUpdateError) throw developmentUpdateError;
    }

    const summary = [
      developmentSummary,
      `Research provider: ${result.searchProvider}; Tavily credits used: ${result.researchUsage.tavilyCreditsUsed}.`,
      result.limitations.length ? `Limitations: ${result.limitations.join(' ')}` : '',
    ]
      .filter(Boolean)
      .join('\n\n')
      .slice(0, 12_000);
    const { error: jobError } = await supabase
      .from('commerce_research_jobs')
      .update({
        status: 'succeeded',
        available_at: job.available_at,
        result_summary: summary,
        error_message: null,
        locked_at: null,
        worker_id: null,
        completed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', job.id);
    if (jobError) throw jobError;

    if (job.schedule_id) {
      const reportAgents: CommerceAgentOutput[] = [
        {
          agentName: 'market_intelligence',
          status: 'succeeded',
          summary: result.summary,
          findings: result.findings,
          limitations: result.limitations,
          payload: {},
          provider: result.analysisProvider,
          model: result.analysisModel,
          inputTokens: result.analysisInputTokens,
          outputTokens: result.analysisOutputTokens,
        },
      ];
      const report = buildWeeklyCommerceReport({
        generatedAt: new Date().toISOString(),
        researchQuestion: job.research_question,
        geography: job.geography,
        executiveSummary: developmentSummary,
        limitations: result.limitations,
        failedAgents: [],
        agents: reportAgents,
        sources: result.sources,
      });
      await saveAndDeliverWeeklyReport(supabase, job, report);
    }
  } catch (error) {
    const message = sanitizedError(error).replaceAll(job.research_question, '[redacted-query]');
    const terminal = job.attempts >= job.max_attempts;
    const availableAt = new Date(
      Date.now() + Math.min(60_000 * 2 ** (job.attempts - 1), 3_600_000),
    );
    const { error: jobError } = await supabase
      .from('commerce_research_jobs')
      .update({
        status: terminal ? 'failed' : 'retrying',
        available_at: availableAt.toISOString(),
        error_message: message,
        locked_at: null,
        worker_id: null,
        completed_at: terminal ? new Date().toISOString() : null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', job.id);
    if (developmentExecutionId) {
      await supabase
        .from('commerce_agent_executions')
        .update({
          status: 'failed',
          error_message: message,
          completed_at: new Date().toISOString(),
        })
        .eq('id', developmentExecutionId);
    }
    if (!marketExecutionSucceeded) {
      await supabase
        .from('commerce_agent_executions')
        .update({
          status: 'failed',
          error_message: message,
          completed_at: new Date().toISOString(),
        })
        .eq('id', execution.id);
    }
    if (jobError) throw jobError;
    console.error(
      JSON.stringify({
        event: 'research_job_failed',
        jobId: job.id,
        attempt: job.attempts,
        terminal,
        message,
      }),
    );
  }
}

async function enqueueDueSchedules(supabase: SupabaseClient<WorkerDatabase>) {
  const now = new Date();
  const { data: schedules, error } = await supabase
    .from('commerce_research_schedules')
    .select('id,owner_id,timezone,weekly_day,weekly_time,next_run_at')
    .eq('enabled', true)
    .not('next_run_at', 'is', null)
    .lte('next_run_at', now.toISOString())
    .limit(25);
  if (error) throw error;

  for (const schedule of schedules || []) {
    const scheduledFor = schedule.next_run_at as string;
    const { error: insertError } = await supabase.from('commerce_research_jobs').upsert(
      {
        owner_id: schedule.owner_id,
        schedule_id: schedule.id,
        research_question:
          'Research current commerce trends, customer needs, competitors, public retail prices, supplier options, and seasonal opportunities. Report only claims supported by source evidence.',
        geography: 'South Africa and international markets',
        status: 'queued',
        available_at: scheduledFor,
        scheduled_for: scheduledFor,
      },
      { onConflict: 'schedule_id,scheduled_for', ignoreDuplicates: true },
    );
    if (insertError) throw insertError;

    const nextRunAt = getNextWeeklyRun(
      now,
      schedule.weekly_day,
      schedule.weekly_time,
      schedule.timezone,
    );
    const { error: updateError } = await supabase
      .from('commerce_research_schedules')
      .update({
        last_run_at: scheduledFor,
        next_run_at: nextRunAt.toISOString(),
        updated_at: now.toISOString(),
      })
      .eq('id', schedule.id)
      .eq('next_run_at', scheduledFor);
    if (updateError) throw updateError;
  }
}

async function runWorker() {
  loadWorkspaceEnvironment();
  const readiness = getResearchProviderReadiness();
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()) {
    throw new Error('Research worker needs NEXT_PUBLIC_SUPABASE_URL.');
  }
  if (!process.env.COMMERCE_SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    throw new Error('Research worker needs COMMERCE_SUPABASE_SERVICE_ROLE_KEY.');
  }
  if (!readiness.searchConfigured || !readiness.llmConfigured) {
    throw new Error(
      'Research worker needs TAVILY_API_KEY or optional COMMERCE_SEARXNG_URL and at least one configured commerce LLM provider.',
    );
  }

  const client = createClient<WorkerDatabase>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.COMMERCE_SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } },
  );
  const { error: cacheSchemaError } = await client
    .from('commerce_research_provider_cache')
    .select('cache_key', { head: true })
    .limit(0);
  if (cacheSchemaError && isSchemaError(cacheSchemaError)) {
    throw new Error(
      'Research worker requires migration 20261210001000_commerce_research_provider_cache.sql.',
    );
  }
  if (cacheSchemaError) throw cacheSchemaError;
  const { error: reportsSchemaError } = await client
    .from('commerce_research_reports')
    .select('id', { head: true })
    .limit(0);
  if (reportsSchemaError && isSchemaError(reportsSchemaError)) {
    throw new Error(
      'Research worker requires migration 20261210001500_commerce_weekly_reports.sql.',
    );
  }
  if (reportsSchemaError) throw reportsSchemaError;
  const workerId = `${hostname()}-${process.pid}`;
  let stopping = false;
  process.on('SIGINT', () => {
    stopping = true;
  });
  process.on('SIGTERM', () => {
    stopping = true;
  });
  console.log(JSON.stringify({ event: 'research_worker_started', workerId }));

  while (!stopping) {
    try {
      await enqueueDueSchedules(client);
      const { data, error } = await client.rpc('claim_commerce_research_job', {
        p_worker_id: workerId,
      });
      if (error) throw error;
      const job = Array.isArray(data) ? data[0] : null;
      if (job) {
        console.log(JSON.stringify({ event: 'research_job_claimed', jobId: job.id }));
        await processJob(client, job as ResearchJob);
        continue;
      }
    } catch (error) {
      console.error(
        JSON.stringify({
          event: 'research_worker_error',
          message: sanitizedError(error),
        }),
      );
      if (isSchemaError(error)) throw error;
    }
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 15_000));
  }
  console.log(JSON.stringify({ event: 'research_worker_stopped', workerId }));
}

runWorker().catch((error: unknown) => {
  console.error(
    JSON.stringify({ event: 'research_worker_startup_failed', message: sanitizedError(error) }),
  );
  process.exitCode = 1;
});
