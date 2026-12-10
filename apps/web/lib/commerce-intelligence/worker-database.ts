type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

type Table<Row, Insert, Update> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: [];
};

export type ResearchJobRow = {
  id: string;
  owner_id: string;
  schedule_id: string | null;
  product_id: string | null;
  research_question: string;
  geography: string;
  status: 'queued' | 'running' | 'retrying' | 'succeeded' | 'partial' | 'failed';
  attempts: number;
  max_attempts: number;
  available_at: string;
  scheduled_for: string | null;
  worker_id: string | null;
  locked_at: string | null;
  result_summary: string | null;
  error_message: string | null;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
};

export type WorkerDatabase = {
  public: {
    Tables: {
      commerce_research_reports: Table<
        {
          id: string;
          owner_id: string;
          job_id: string;
          title: string;
          report: Json;
          delivery_status: 'pending' | 'not_configured' | 'sent' | 'failed';
          delivery_error: string | null;
          delivered_at: string | null;
          created_at: string;
        },
        {
          id?: string;
          owner_id: string;
          job_id: string;
          title: string;
          report: Json;
          delivery_status?: 'pending' | 'not_configured' | 'sent' | 'failed';
          delivery_error?: string | null;
          delivered_at?: string | null;
        },
        Partial<{
          title: string;
          report: Json;
          delivery_status: 'pending' | 'not_configured' | 'sent' | 'failed';
          delivery_error: string | null;
          delivered_at: string | null;
        }>
      >;
      commerce_research_provider_cache: Table<
        {
          owner_id: string;
          cache_key: string;
          provider: 'tavily' | 'searxng';
          payload: Json;
          expires_at: string;
          created_at: string;
        },
        {
          owner_id: string;
          cache_key: string;
          provider: 'tavily' | 'searxng';
          payload: Json;
          expires_at: string;
        },
        Partial<{ provider: 'tavily' | 'searxng'; payload: Json; expires_at: string }>
      >;
      commerce_financial_scenarios: Table<
        {
          id: string;
          owner_id: string;
          product_id: string;
          inputs: Json;
          scenarios: Json;
          calculated_at: string;
        },
        {
          id?: string;
          owner_id: string;
          product_id: string;
          inputs: Json;
          scenarios: Json;
        },
        Partial<{ inputs: Json; scenarios: Json }>
      >;
      commerce_agent_executions: Table<
        {
          id: string;
          owner_id: string;
          job_id: string;
          agent_name: string;
          provider: string | null;
          model: string | null;
          status: 'running' | 'succeeded' | 'failed';
          input_tokens: number | null;
          output_tokens: number | null;
          depends_on_execution_id: string | null;
          output: Json;
          source_evidence_ids: string[];
          error_message: string | null;
          started_at: string;
          completed_at: string | null;
        },
        {
          id?: string;
          owner_id: string;
          job_id: string;
          agent_name: string;
          provider?: string | null;
          model?: string | null;
          status?: 'running' | 'succeeded' | 'failed';
          depends_on_execution_id?: string | null;
          output?: Json;
          source_evidence_ids?: string[];
        },
        Partial<{
          provider: string | null;
          model: string | null;
          status: 'running' | 'succeeded' | 'failed';
          input_tokens: number | null;
          output_tokens: number | null;
          depends_on_execution_id: string | null;
          output: Json;
          source_evidence_ids: string[];
          error_message: string | null;
          completed_at: string | null;
        }>
      >;
      commerce_products: Table<
        {
          id: string;
          owner_id: string;
          name: string;
          description: string | null;
          category: string | null;
          market: string;
          source_url: string | null;
          product_url: string | null;
          target_audience: string | null;
          specifications: Json;
          variants: Json;
          lifecycle_status: string;
          confidence_score: number | null;
          image_rights_status: string;
        },
        {
          id?: string;
          owner_id: string;
          name: string;
          description?: string | null;
          category?: string | null;
          market?: string;
          source_url?: string | null;
          product_url?: string | null;
          target_audience?: string | null;
          specifications?: Json;
          variants?: Json;
          lifecycle_status?: string;
          confidence_score?: number | null;
          image_rights_status?: string;
          updated_at?: string;
        },
        Partial<{
          owner_id: string;
          name: string;
          description: string | null;
          category: string | null;
          market: string;
          source_url: string | null;
          product_url: string | null;
          target_audience: string | null;
          specifications: Json;
          variants: Json;
          lifecycle_status: string;
          confidence_score: number | null;
          image_rights_status: string;
          updated_at: string;
        }>
      >;
      commerce_research_evidence: Table<
        {
          id: string;
          owner_id: string;
          job_id: string | null;
          product_id: string | null;
          source_name: string;
          source_url: string | null;
          source_type: string;
          geography: string | null;
          observation: string;
          confidence: number | null;
          observed_at: string;
          research_question: string | null;
          verification_status: string;
          evidence_type: string;
          dedupe_key: string | null;
          metadata: Json;
        },
        {
          id?: string;
          owner_id: string;
          job_id?: string | null;
          product_id?: string | null;
          source_name: string;
          source_url?: string | null;
          source_type: string;
          geography?: string | null;
          observation: string;
          confidence?: number | null;
          observed_at?: string;
          research_question?: string | null;
          verification_status?: string;
          evidence_type?: string;
          dedupe_key?: string | null;
          metadata?: Json;
        },
        Partial<{
          job_id: string | null;
          product_id: string | null;
          source_name: string;
          source_url: string | null;
          source_type: string;
          geography: string | null;
          observation: string;
          confidence: number | null;
          research_question: string | null;
          verification_status: string;
          evidence_type: string;
          dedupe_key: string | null;
          metadata: Json;
        }>
      >;
      commerce_research_jobs: Table<
        ResearchJobRow,
        {
          id?: string;
          owner_id: string;
          schedule_id?: string | null;
          product_id?: string | null;
          research_question: string;
          geography?: string;
          status?: ResearchJobRow['status'];
          attempts?: number;
          max_attempts?: number;
          available_at?: string;
          scheduled_for?: string | null;
        },
        Partial<{
          status: ResearchJobRow['status'];
          attempts: number;
          available_at: string;
          worker_id: string | null;
          locked_at: string | null;
          result_summary: string | null;
          error_message: string | null;
          started_at: string | null;
          completed_at: string | null;
          updated_at: string;
        }>
      >;
      commerce_research_schedules: Table<
        {
          id: string;
          owner_id: string;
          enabled: boolean;
          timezone: string;
          weekly_day: number;
          weekly_time: string;
          next_run_at: string | null;
          last_run_at: string | null;
        },
        {
          id?: string;
          owner_id: string;
          enabled?: boolean;
          timezone?: string;
          weekly_day?: number;
          weekly_time?: string;
          next_run_at?: string | null;
        },
        Partial<{
          enabled: boolean;
          timezone: string;
          weekly_day: number;
          weekly_time: string;
          next_run_at: string | null;
          last_run_at: string | null;
          updated_at: string;
        }>
      >;
    };
    Views: Record<string, never>;
    Functions: {
      claim_commerce_research_job: {
        Args: { p_worker_id: string };
        Returns: ResearchJobRow[];
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
