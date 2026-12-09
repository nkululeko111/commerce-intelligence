import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { createHash } from 'node:crypto';
import { hostname } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import {
  analyzeCommerceSources,
  getResearchProviderReadiness,
  runCommerceResearch,
  type ResearchCache,
  type ResearchSource,
} from '../lib/commerce-intelligence/research.ts';
import {
  commerceAgentDefinitions,
  runCommerceAgent,
  type AgentProductContext,
  type AgentJson,
  type CommerceAgentName,
  type CommerceAgentOutput,
} from '../lib/commerce-intelligence/agents.ts';
import { isFinanceInputs } from '../lib/commerce-intelligence/finance.ts';
import type { ResearchFinding } from '../lib/commerce-intelligence/research.ts';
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

async function loadAgentProduct(
  supabase: SupabaseClient<WorkerDatabase>,
  job: ResearchJob,
): Promise<AgentProductContext | null> {
  if (!job.product_id) return null;
  const { data: baseProduct, error: baseError } = await supabase
    .from('commerce_products')
    .select('name,description')
    .eq('id', job.product_id)
    .eq('owner_id', job.owner_id)
    .maybeSingle();
  if (baseError) throw baseError;
  if (!baseProduct) return null;

  const { data: details, error: detailsError } = await supabase
    .from('commerce_products')
    .select('product_url,specifications,variants,image_rights_status')
    .eq('id', job.product_id)
    .eq('owner_id', job.owner_id)
    .maybeSingle();
  if (detailsError && !isSchemaError(detailsError)) throw detailsError;
  return {
    name: baseProduct.name,
    description: baseProduct.description,
    publicProductUrl: details?.product_url || null,
    specifications: isRecord(details?.specifications) ? details.specifications : null,
    variants: Array.isArray(details?.variants) ? details.variants : null,
    imageRightsStatus: details?.image_rights_status || null,
  };
}

async function loadAgentFinanceInputs(supabase: SupabaseClient<WorkerDatabase>, job: ResearchJob) {
  if (!job.product_id) return undefined;
  const { data, error } = await supabase
    .from('commerce_financial_scenarios')
    .select('inputs')
    .eq('product_id', job.product_id)
    .eq('owner_id', job.owner_id)
    .order('calculated_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error && !isSchemaError(error)) throw error;
  return isFinanceInputs(data?.inputs) ? data.inputs : undefined;
}

function agentOutputForStorage(output: CommerceAgentOutput) {
  return {
    agentName: output.agentName,
    status: output.status,
    summary: output.summary,
    findings: output.findings,
    limitations: output.limitations,
    payload: output.payload,
  };
}

function isResearchFinding(value: unknown): value is ResearchFinding {
  if (!isRecord(value)) return false;
  const evidenceTypes = new Set([
    'demand',
    'customer_need',
    'competitor',
    'retail_price',
    'supplier',
    'trend',
    'seasonal',
    'other',
  ]);
  return (
    typeof value.sourceIndex === 'number' &&
    Number.isInteger(value.sourceIndex) &&
    typeof value.claim === 'string' &&
    typeof value.evidenceType === 'string' &&
    evidenceTypes.has(value.evidenceType) &&
    typeof value.confidence === 'number' &&
    Number.isInteger(value.confidence)
  );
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

function persistedAgentOutput(
  agentName: CommerceAgentName,
  value: unknown,
): CommerceAgentOutput | null {
  if (!isRecord(value)) return null;
  const findings = Array.isArray(value.findings) ? value.findings.filter(isResearchFinding) : null;
  if (typeof value.summary !== 'string' || findings === null) return null;
  const status = value.status === 'requires_input' ? 'requires_input' : 'succeeded';
  return {
    agentName,
    status,
    summary: value.summary,
    findings,
    limitations: Array.isArray(value.limitations)
      ? value.limitations.filter((item): item is string => typeof item === 'string')
      : [],
    payload: isAgentJsonRecord(value.payload) ? value.payload : {},
    provider: null,
    model: null,
    inputTokens: 0,
    outputTokens: 0,
  };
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
      agent_name: 'chief_commerce_intelligence',
      status: 'running',
    })
    .select('id')
    .single();
  if (createExecutionError) throw createExecutionError;

  try {
    const result = await runCommerceResearch(job.research_question, job.geography, {
      cache: createResearchCache(supabase, job.owner_id),
    });
    const chiefEvidenceIds = await saveAgentEvidence(
      supabase,
      job,
      result.sources,
      result.findings,
      'chief_commerce_intelligence',
    );
    const chiefInitialOutput = {
      summary: result.summary,
      findings: result.findings,
      limitations: result.limitations,
      searchProvider: result.searchProvider,
      researchUsage: result.researchUsage,
    };
    const { error: chiefProgressError } = await supabase
      .from('commerce_agent_executions')
      .update({
        provider: result.analysisProvider,
        model: result.analysisModel,
        input_tokens: result.queryInputTokens + result.analysisInputTokens,
        output_tokens: result.queryOutputTokens + result.analysisOutputTokens,
        output: chiefInitialOutput,
        source_evidence_ids: chiefEvidenceIds,
      })
      .eq('id', execution.id);
    if (chiefProgressError) throw chiefProgressError;

    const { data: previousExecutions, error: previousExecutionsError } = await supabase
      .from('commerce_agent_executions')
      .select('agent_name,output')
      .eq('job_id', job.id)
      .eq('status', 'succeeded')
      .neq('id', execution.id);
    if (previousExecutionsError) throw previousExecutionsError;

    const knownAgentNames = new Set<string>(commerceAgentDefinitions.map((agent) => agent.name));
    const completedAgents = new Map<CommerceAgentName, CommerceAgentOutput>();
    for (const previous of previousExecutions || []) {
      if (!knownAgentNames.has(previous.agent_name)) continue;
      const output = persistedAgentOutput(
        previous.agent_name as CommerceAgentName,
        previous.output,
      );
      if (output) completedAgents.set(output.agentName, output);
    }

    const product = await loadAgentProduct(supabase, job);
    const financeInputs = await loadAgentFinanceInputs(supabase, job);
    const agentFailures: string[] = [];
    let dependencyExecutionId = execution.id;
    let synthesisProviderName: string | null = null;
    let synthesisModelName: string | null = null;
    const concurrency = 3;

    for (let offset = 0; offset < commerceAgentDefinitions.length; offset += concurrency) {
      const batch = commerceAgentDefinitions
        .slice(offset, offset + concurrency)
        .filter((agent) => !completedAgents.has(agent.name));
      if (batch.length === 0) continue;

      const { data: batchExecutions, error: batchExecutionError } = await supabase
        .from('commerce_agent_executions')
        .insert(
          batch.map((agent) => ({
            owner_id: job.owner_id,
            job_id: job.id,
            agent_name: agent.name,
            status: 'running' as const,
            depends_on_execution_id: dependencyExecutionId,
          })),
        )
        .select('id,agent_name');
      if (batchExecutionError) throw batchExecutionError;
      const executionByAgent = new Map(
        (batchExecutions || []).map((agentExecution) => [
          agentExecution.agent_name,
          agentExecution.id,
        ]),
      );
      const executionsInBatch = [...executionByAgent.values()];
      if (executionsInBatch.length > 0) dependencyExecutionId = executionsInBatch[0];

      const batchResults = await Promise.all(
        batch.map(async (agent) => {
          const agentExecutionId = executionByAgent.get(agent.name);
          if (!agentExecutionId) throw new Error(`Execution record missing for ${agent.name}.`);
          try {
            const output = await runCommerceAgent(agent.name, {
              researchQuestion: job.research_question,
              geography: job.geography,
              sources: result.sources,
              chiefFindings: result.findings,
              priorAgentResults: [...completedAgents.values()].map(
                ({ agentName, summary, findings }) => ({
                  agentName,
                  summary,
                  findings: findings.slice(0, 4),
                }),
              ),
              product,
              financeInputs,
            });
            const evidenceIds = await saveAgentEvidence(
              supabase,
              job,
              result.sources,
              output.findings,
              output.agentName,
            );
            const { error: updateError } = await supabase
              .from('commerce_agent_executions')
              .update({
                provider: output.provider,
                model: output.model,
                status: 'succeeded',
                input_tokens: output.inputTokens,
                output_tokens: output.outputTokens,
                output: agentOutputForStorage(output),
                source_evidence_ids: evidenceIds,
                completed_at: new Date().toISOString(),
              })
              .eq('id', agentExecutionId);
            if (updateError) throw updateError;
            return { output, error: null as string | null };
          } catch (error) {
            const message = sanitizedError(error).replaceAll(
              job.research_question,
              '[redacted-query]',
            );
            const { error: updateError } = await supabase
              .from('commerce_agent_executions')
              .update({
                status: 'failed',
                error_message: message,
                completed_at: new Date().toISOString(),
              })
              .eq('id', agentExecutionId);
            if (updateError) throw updateError;
            console.error(
              JSON.stringify({
                event: 'research_agent_failed',
                jobId: job.id,
                agentName: agent.name,
                attempt: job.attempts,
                message,
              }),
            );
            return { output: null, error: `${agent.name}: ${message}` };
          }
        }),
      );
      for (const item of batchResults) {
        if (item.output) {
          completedAgents.set(item.output.agentName, item.output);
        }
        if (item.error) agentFailures.push(item.error);
      }
    }

    const specialistResults = [...completedAgents.values()].map(
      ({ agentName, summary, findings }) => ({
        agentName,
        summary,
        findings: findings.slice(0, 4),
      }),
    );
    let finalSummary = result.summary;
    let synthesisTokens = { input: 0, output: 0 };
    const { data: synthesisExecution, error: synthesisInsertError } = await supabase
      .from('commerce_agent_executions')
      .insert({
        owner_id: job.owner_id,
        job_id: job.id,
        agent_name: 'chief_commerce_intelligence_synthesis',
        status: 'running',
        depends_on_execution_id: dependencyExecutionId,
      })
      .select('id')
      .single();
    if (synthesisInsertError) throw synthesisInsertError;

    try {
      const synthesis = await analyzeCommerceSources({
        researchQuestion: job.research_question,
        geography: job.geography,
        sources: result.sources,
        agentName: 'Chief Commerce Intelligence Agent',
        focus:
          'Synthesize specialist findings, distinguish corroboration from contradiction, and state what commercial decisions remain blocked by missing evidence or inputs.',
        chiefFindings: result.findings,
        priorAgentResults: specialistResults,
      });
      synthesisProviderName = synthesis.provider;
      synthesisModelName = synthesis.model;
      const synthesisEvidenceIds = await saveAgentEvidence(
        supabase,
        job,
        result.sources,
        synthesis.value.findings,
        'chief_commerce_intelligence_synthesis',
      );
      finalSummary = synthesis.value.summary;
      synthesisTokens = {
        input: synthesis.inputTokens,
        output: synthesis.outputTokens,
      };
      const { error: synthesisUpdateError } = await supabase
        .from('commerce_agent_executions')
        .update({
          provider: synthesis.provider,
          model: synthesis.model,
          status: 'succeeded',
          input_tokens: synthesis.inputTokens,
          output_tokens: synthesis.outputTokens,
          output: {
            summary: synthesis.value.summary,
            findings: synthesis.value.findings,
            limitations: synthesis.value.limitations,
            sharedAgentCount: specialistResults.length,
          },
          source_evidence_ids: synthesisEvidenceIds,
          completed_at: new Date().toISOString(),
        })
        .eq('id', synthesisExecution.id);
      if (synthesisUpdateError) throw synthesisUpdateError;
    } catch (error) {
      const message = sanitizedError(error).replaceAll(job.research_question, '[redacted-query]');
      agentFailures.push(`chief_commerce_intelligence_synthesis: ${message}`);
      const { error: synthesisFailureError } = await supabase
        .from('commerce_agent_executions')
        .update({
          status: 'failed',
          error_message: message,
          completed_at: new Date().toISOString(),
        })
        .eq('id', synthesisExecution.id);
      if (synthesisFailureError) throw synthesisFailureError;
    }

    const providers = new Set([result.queryProvider, result.analysisProvider]);
    if (synthesisProviderName) providers.add(synthesisProviderName);
    const models = new Set([result.queryModel, result.analysisModel]);
    if (synthesisModelName) models.add(synthesisModelName);
    const summary = [
      finalSummary,
      `Research provider: ${result.searchProvider}; Tavily credits used: ${result.researchUsage.tavilyCreditsUsed}.`,
      ...specialistResults.map((item) => `${item.agentName}: ${item.summary}`),
      agentFailures.length ? `Execution issues: ${agentFailures.join(' ')}` : '',
      result.limitations.length ? `Limitations: ${result.limitations.join(' ')}` : '',
    ]
      .filter(Boolean)
      .join('\n\n')
      .slice(0, 12_000);
    const needsRetry =
      agentFailures.length > 0 ||
      result.limitations.some((item) => item.includes('search queries failed'));
    const retryPending = needsRetry && job.attempts < job.max_attempts;
    const finalStatus = retryPending ? 'retrying' : needsRetry ? 'partial' : 'succeeded';
    if (job.schedule_id && !retryPending) {
      const report = buildWeeklyCommerceReport({
        generatedAt: new Date().toISOString(),
        researchQuestion: job.research_question,
        geography: job.geography,
        executiveSummary: finalSummary,
        limitations: result.limitations,
        failedAgents: agentFailures,
        agents: [...completedAgents.values()],
        sources: result.sources,
      });
      await saveAndDeliverWeeklyReport(supabase, job, report);
    }
    const nextAttemptAt = new Date(
      Date.now() + Math.min(60_000 * 2 ** (job.attempts - 1), 3_600_000),
    );
    const { error: jobError } = await supabase
      .from('commerce_research_jobs')
      .update({
        status: finalStatus,
        available_at: retryPending ? nextAttemptAt.toISOString() : job.available_at,
        result_summary: summary,
        error_message: needsRetry
          ? agentFailures.join(' ').slice(0, 500) || 'Some searches failed.'
          : null,
        locked_at: null,
        worker_id: null,
        completed_at: retryPending ? null : new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', job.id);
    if (jobError) throw jobError;

    const { error: executionError } = await supabase
      .from('commerce_agent_executions')
      .update({
        provider: providers.size === 1 ? result.analysisProvider : 'mixed',
        model: [...models].join(', ').slice(0, 240),
        status: 'succeeded',
        input_tokens:
          result.queryInputTokens +
          result.analysisInputTokens +
          synthesisTokens.input +
          [...completedAgents.values()].reduce((total, output) => total + output.inputTokens, 0),
        output_tokens:
          result.queryOutputTokens +
          result.analysisOutputTokens +
          synthesisTokens.output +
          [...completedAgents.values()].reduce((total, output) => total + output.outputTokens, 0),
        output: {
          summary: finalSummary,
          initialFindings: result.findings,
          searchProvider: result.searchProvider,
          researchUsage: result.researchUsage,
          specialistResults,
          limitations: result.limitations,
          failedAgents: agentFailures,
        },
        source_evidence_ids: chiefEvidenceIds,
        completed_at: new Date().toISOString(),
      })
      .eq('id', execution.id);
    if (executionError) throw executionError;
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
    const { error: executionError } = await supabase
      .from('commerce_agent_executions')
      .update({
        status: 'failed',
        error_message: message,
        completed_at: new Date().toISOString(),
      })
      .eq('id', execution.id);
    if (jobError || executionError) {
      throw new Error(
        [jobError?.message, executionError?.message].filter(Boolean).join('; ') ||
          'Could not persist the research failure.',
      );
    }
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
