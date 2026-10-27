export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.15"
  }
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      account_deletion_attempts: {
        Row: {
          failed_count: number
          user_id: string
          window_started_at: string
        }
        Insert: {
          failed_count?: number
          user_id: string
          window_started_at?: string
        }
        Update: {
          failed_count?: number
          user_id?: string
          window_started_at?: string
        }
        Relationships: []
      }
      account_deletions: {
        Row: {
          deleted_at: string
          id: string
          reason_code: string
          user_id_hash: string
        }
        Insert: {
          deleted_at?: string
          id?: string
          reason_code: string
          user_id_hash: string
        }
        Update: {
          deleted_at?: string
          id?: string
          reason_code?: string
          user_id_hash?: string
        }
        Relationships: []
      }
      account_balance_snapshots: {
        Row: {
          account_id: string
          balance_cents: number
          captured_at: string
          created_at: string
          id: string
          source: string
          user_id: string
        }
        Insert: {
          account_id: string
          balance_cents: number
          captured_at?: string
          created_at?: string
          id?: string
          source?: string
          user_id: string
        }
        Update: {
          account_id?: string
          balance_cents?: number
          captured_at?: string
          created_at?: string
          id?: string
          source?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "account_balance_snapshots_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "financial_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_events: {
        Row: {
          created_at: string
          entity_id: string | null
          entity_type: string
          event_type: string
          id: string
          metadata: Json
          user_id: string
        }
        Insert: {
          created_at?: string
          entity_id?: string | null
          entity_type: string
          event_type: string
          id?: string
          metadata?: Json
          user_id: string
        }
        Update: {
          created_at?: string
          entity_id?: string | null
          entity_type?: string
          event_type?: string
          id?: string
          metadata?: Json
          user_id?: string
        }
        Relationships: []
      }
      budget_bucket_targets: {
        Row: {
          bucket_id: string
          cap_type: Database["public"]["Enums"]["cap_type"]
          created_at: string
          id: string
          paycheck_target_cents: number | null
          period_id: string
          planned_cents: number
          rollover_policy: Database["public"]["Enums"]["rollover_policy"]
          updated_at: string
          user_id: string
        }
        Insert: {
          bucket_id: string
          cap_type?: Database["public"]["Enums"]["cap_type"]
          created_at?: string
          id?: string
          paycheck_target_cents?: number | null
          period_id: string
          planned_cents?: number
          rollover_policy?: Database["public"]["Enums"]["rollover_policy"]
          updated_at?: string
          user_id: string
        }
        Update: {
          bucket_id?: string
          cap_type?: Database["public"]["Enums"]["cap_type"]
          created_at?: string
          id?: string
          paycheck_target_cents?: number | null
          period_id?: string
          planned_cents?: number
          rollover_policy?: Database["public"]["Enums"]["rollover_policy"]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "budget_bucket_targets_bucket_id_fkey"
            columns: ["user_id", "bucket_id"]
            isOneToOne: false
            referencedRelation: "budget_buckets"
            referencedColumns: ["user_id", "id"]
          },
          {
            foreignKeyName: "budget_bucket_targets_period_id_fkey"
            columns: ["user_id", "period_id"]
            isOneToOne: false
            referencedRelation: "budget_periods"
            referencedColumns: ["user_id", "id"]
          },
        ]
      }
      budget_buckets: {
        Row: {
          archived_at: string | null
          bucket_type: Database["public"]["Enums"]["bucket_type"]
          created_at: string
          default_cap_type: Database["public"]["Enums"]["cap_type"]
          default_monthly_target_cents: number
          funded_goal_id: string | null
          id: string
          include_in_reports: boolean
          is_active: boolean
          is_system: boolean
          name: string
          parent_id: string | null
          sort_order: number
          updated_at: string
          user_id: string
        }
        Insert: {
          archived_at?: string | null
          bucket_type: Database["public"]["Enums"]["bucket_type"]
          created_at?: string
          default_cap_type?: Database["public"]["Enums"]["cap_type"]
          default_monthly_target_cents?: number
          funded_goal_id?: string | null
          id?: string
          include_in_reports?: boolean
          is_active?: boolean
          is_system?: boolean
          name: string
          parent_id?: string | null
          sort_order?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          archived_at?: string | null
          bucket_type?: Database["public"]["Enums"]["bucket_type"]
          created_at?: string
          default_cap_type?: Database["public"]["Enums"]["cap_type"]
          default_monthly_target_cents?: number
          funded_goal_id?: string | null
          id?: string
          include_in_reports?: boolean
          is_active?: boolean
          is_system?: boolean
          name?: string
          parent_id?: string | null
          sort_order?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "budget_buckets_funded_goal_id_fkey"
            columns: ["user_id", "funded_goal_id"]
            isOneToOne: false
            referencedRelation: "goals"
            referencedColumns: ["user_id", "id"]
          },
          {
            foreignKeyName: "budget_buckets_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "budget_buckets"
            referencedColumns: ["id"]
          },
        ]
      }
      budget_categories: {
        Row: {
          allocated_cents: number
          budget_id: string
          category_id: string
          created_at: string
          id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          allocated_cents?: number
          budget_id: string
          category_id: string
          created_at?: string
          id?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          allocated_cents?: number
          budget_id?: string
          category_id?: string
          created_at?: string
          id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "budget_categories_budget_id_fkey"
            columns: ["budget_id"]
            isOneToOne: false
            referencedRelation: "monthly_budgets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "budget_categories_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "transaction_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      budget_periods: {
        Row: {
          created_at: string
          ends_on: string
          id: string
          month: number | null
          paycheck_id: string | null
          period_type: Database["public"]["Enums"]["budget_period_type"]
          starts_on: string
          updated_at: string
          user_id: string
          year: number
        }
        Insert: {
          created_at?: string
          ends_on: string
          id?: string
          month?: number | null
          paycheck_id?: string | null
          period_type?: Database["public"]["Enums"]["budget_period_type"]
          starts_on: string
          updated_at?: string
          user_id: string
          year: number
        }
        Update: {
          created_at?: string
          ends_on?: string
          id?: string
          month?: number | null
          paycheck_id?: string | null
          period_type?: Database["public"]["Enums"]["budget_period_type"]
          starts_on?: string
          updated_at?: string
          user_id?: string
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "budget_periods_paycheck_id_fkey"
            columns: ["paycheck_id"]
            isOneToOne: false
            referencedRelation: "paychecks"
            referencedColumns: ["id"]
          },
        ]
      }
      categorization_rules: {
        Row: {
          bucket_id: string | null
          created_at: string
          id: string
          is_active: boolean
          match_pattern: string
          match_type: Database["public"]["Enums"]["categorization_match_type"]
          merchant_id: string | null
          priority: number
          transaction_type: Database["public"]["Enums"]["transaction_type"] | null
          updated_at: string
          user_id: string
        }
        Insert: {
          bucket_id?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          match_pattern: string
          match_type?: Database["public"]["Enums"]["categorization_match_type"]
          merchant_id?: string | null
          priority?: number
          transaction_type?: Database["public"]["Enums"]["transaction_type"] | null
          updated_at?: string
          user_id: string
        }
        Update: {
          bucket_id?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          match_pattern?: string
          match_type?: Database["public"]["Enums"]["categorization_match_type"]
          merchant_id?: string | null
          priority?: number
          transaction_type?: Database["public"]["Enums"]["transaction_type"] | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "categorization_rules_bucket_fkey"
            columns: ["user_id", "bucket_id"]
            isOneToOne: false
            referencedRelation: "budget_buckets"
            referencedColumns: ["user_id", "id"]
          },
          {
            foreignKeyName: "categorization_rules_merchant_fkey"
            columns: ["user_id", "merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["user_id", "id"]
          },
        ]
      }
      category_rules: {
        Row: {
          category_id: string
          created_at: string
          id: string
          match_pattern: string
          priority: number
          updated_at: string
          user_id: string
        }
        Insert: {
          category_id: string
          created_at?: string
          id?: string
          match_pattern: string
          priority?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          category_id?: string
          created_at?: string
          id?: string
          match_pattern?: string
          priority?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "category_rules_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "transaction_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      debt_payments: {
        Row: {
          amount_cents: number
          created_at: string
          debt_id: string
          id: string
          paid_on: string
          payment_type: Database["public"]["Enums"]["debt_payment_type"]
          transaction_id: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          amount_cents: number
          created_at?: string
          debt_id: string
          id?: string
          paid_on: string
          payment_type: Database["public"]["Enums"]["debt_payment_type"]
          transaction_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          amount_cents?: number
          created_at?: string
          debt_id?: string
          id?: string
          paid_on?: string
          payment_type?: Database["public"]["Enums"]["debt_payment_type"]
          transaction_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "debt_payments_debt_id_fkey"
            columns: ["debt_id"]
            isOneToOne: false
            referencedRelation: "debts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "debt_payments_transaction_id_fkey"
            columns: ["transaction_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["id"]
          },
        ]
      }
      debt_promotions: {
        Row: {
          balance_cents: number
          created_at: string
          debt_id: string
          description: string | null
          expires_on: string
          id: string
          is_deferred_interest: boolean
          promo_apr_basis_points: number
          updated_at: string
          user_id: string
        }
        Insert: {
          balance_cents: number
          created_at?: string
          debt_id: string
          description?: string | null
          expires_on: string
          id?: string
          is_deferred_interest?: boolean
          promo_apr_basis_points?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          balance_cents?: number
          created_at?: string
          debt_id?: string
          description?: string | null
          expires_on?: string
          id?: string
          is_deferred_interest?: boolean
          promo_apr_basis_points?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "debt_promotions_debt_fkey"
            columns: ["user_id", "debt_id"]
            isOneToOne: false
            referencedRelation: "debts"
            referencedColumns: ["user_id", "id"]
          },
        ]
      }
      debt_rate_history: {
        Row: {
          apr_basis_points: number
          created_at: string
          debt_id: string
          effective_on: string
          id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          apr_basis_points: number
          created_at?: string
          debt_id: string
          effective_on: string
          id?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          apr_basis_points?: number
          created_at?: string
          debt_id?: string
          effective_on?: string
          id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "debt_rate_history_debt_fkey"
            columns: ["user_id", "debt_id"]
            isOneToOne: false
            referencedRelation: "debts"
            referencedColumns: ["user_id", "id"]
          },
        ]
      }
      debts: {
        Row: {
          account_id: string | null
          apr_basis_points: number
          balance_cents: number
          created_at: string
          debt_type: string
          id: string
          is_active: boolean
          minimum_payment_cents: number
          name: string
          paid_on: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          account_id?: string | null
          apr_basis_points: number
          balance_cents: number
          created_at?: string
          debt_type?: string
          id?: string
          is_active?: boolean
          minimum_payment_cents: number
          name: string
          paid_on?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          account_id?: string | null
          apr_basis_points?: number
          balance_cents?: number
          created_at?: string
          debt_type?: string
          id?: string
          is_active?: boolean
          minimum_payment_cents?: number
          name?: string
          paid_on?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "debts_account_fkey"
            columns: ["user_id", "account_id"]
            isOneToOne: false
            referencedRelation: "financial_accounts"
            referencedColumns: ["user_id", "id"]
          },
        ]
      }
      financial_accounts: {
        Row: {
          account_type: Database["public"]["Enums"]["account_type"]
          balance_as_of: string | null
          closed_at: string | null
          created_at: string
          current_balance_cents: number
          id: string
          institution_name: string | null
          is_active: boolean
          is_emergency_savings: boolean
          masked_identifier: string | null
          name: string
          role: Database["public"]["Enums"]["account_role"]
          source: Database["public"]["Enums"]["record_source"]
          updated_at: string
          user_id: string
        }
        Insert: {
          account_type: Database["public"]["Enums"]["account_type"]
          balance_as_of?: string | null
          closed_at?: string | null
          created_at?: string
          current_balance_cents?: number
          id?: string
          institution_name?: string | null
          is_active?: boolean
          is_emergency_savings?: boolean
          masked_identifier?: string | null
          name: string
          role?: Database["public"]["Enums"]["account_role"]
          source?: Database["public"]["Enums"]["record_source"]
          updated_at?: string
          user_id: string
        }
        Update: {
          account_type?: Database["public"]["Enums"]["account_type"]
          balance_as_of?: string | null
          closed_at?: string | null
          created_at?: string
          current_balance_cents?: number
          id?: string
          institution_name?: string | null
          is_active?: boolean
          is_emergency_savings?: boolean
          masked_identifier?: string | null
          name?: string
          role?: Database["public"]["Enums"]["account_role"]
          source?: Database["public"]["Enums"]["record_source"]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      goal_contributions: {
        Row: {
          amount_cents: number
          contributed_on: string
          created_at: string
          goal_id: string
          id: string
          source_allocation_id: string | null
          source_transaction_id: string | null
          user_id: string
        }
        Insert: {
          amount_cents: number
          contributed_on: string
          created_at?: string
          goal_id: string
          id?: string
          source_allocation_id?: string | null
          source_transaction_id?: string | null
          user_id: string
        }
        Update: {
          amount_cents?: number
          contributed_on?: string
          created_at?: string
          goal_id?: string
          id?: string
          source_allocation_id?: string | null
          source_transaction_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "goal_contributions_goal_id_fkey"
            columns: ["goal_id"]
            isOneToOne: false
            referencedRelation: "goals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "goal_contributions_source_allocation_id_fkey"
            columns: ["source_allocation_id"]
            isOneToOne: false
            referencedRelation: "paycheck_allocations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "goal_contributions_source_transaction_id_fkey"
            columns: ["source_transaction_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["id"]
          },
        ]
      }
      goals: {
        Row: {
          created_at: string
          current_cents: number
          funding_strategy: string
          goal_type: Database["public"]["Enums"]["goal_type"]
          id: string
          is_emergency: boolean
          linked_account_id: string | null
          linked_debt_id: string | null
          name: string
          priority: number
          required_minimum_contribution_cents: number | null
          status: Database["public"]["Enums"]["goal_status"]
          target_cents: number
          target_date: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          current_cents?: number
          funding_strategy?: string
          goal_type?: Database["public"]["Enums"]["goal_type"]
          id?: string
          is_emergency?: boolean
          linked_account_id?: string | null
          linked_debt_id?: string | null
          name: string
          priority?: number
          required_minimum_contribution_cents?: number | null
          status?: Database["public"]["Enums"]["goal_status"]
          target_cents: number
          target_date?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          current_cents?: number
          funding_strategy?: string
          goal_type?: Database["public"]["Enums"]["goal_type"]
          id?: string
          is_emergency?: boolean
          linked_account_id?: string | null
          linked_debt_id?: string | null
          name?: string
          priority?: number
          required_minimum_contribution_cents?: number | null
          status?: Database["public"]["Enums"]["goal_status"]
          target_cents?: number
          target_date?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "goals_linked_account_id_fkey"
            columns: ["linked_account_id"]
            isOneToOne: false
            referencedRelation: "financial_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "goals_linked_debt_fkey"
            columns: ["user_id", "linked_debt_id"]
            isOneToOne: false
            referencedRelation: "debts"
            referencedColumns: ["user_id", "id"]
          },
        ]
      }
      import_rows: {
        Row: {
          created_at: string
          dedup_hash: string | null
          file_id: string
          id: string
          normalized_data: Json | null
          raw_data: Json | null
          row_number: number
          status: Database["public"]["Enums"]["import_row_status"]
          transaction_id: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          dedup_hash?: string | null
          file_id: string
          id?: string
          normalized_data?: Json | null
          raw_data?: Json | null
          row_number: number
          status?: Database["public"]["Enums"]["import_row_status"]
          transaction_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          dedup_hash?: string | null
          file_id?: string
          id?: string
          normalized_data?: Json | null
          raw_data?: Json | null
          row_number?: number
          status?: Database["public"]["Enums"]["import_row_status"]
          transaction_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "import_rows_file_id_fkey"
            columns: ["file_id"]
            isOneToOne: false
            referencedRelation: "imported_files"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "import_rows_transaction_id_fkey"
            columns: ["transaction_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["id"]
          },
        ]
      }
      imported_files: {
        Row: {
          content_type: string | null
          coverage: Json
          created_at: string
          error_message: string | null
          filename: string | null
          id: string
          label: string
          purpose: string
          row_count: number
          status: Database["public"]["Enums"]["import_file_status"]
          updated_at: string
          user_id: string
        }
        Insert: {
          content_type?: string | null
          coverage?: Json
          created_at?: string
          error_message?: string | null
          filename?: string | null
          id?: string
          label: string
          purpose?: string
          row_count?: number
          status?: Database["public"]["Enums"]["import_file_status"]
          updated_at?: string
          user_id: string
        }
        Update: {
          content_type?: string | null
          coverage?: Json
          created_at?: string
          error_message?: string | null
          filename?: string | null
          id?: string
          label?: string
          purpose?: string
          row_count?: number
          status?: Database["public"]["Enums"]["import_file_status"]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      merchant_aliases: {
        Row: {
          alias_pattern: string
          created_at: string
          id: string
          merchant_id: string
          user_id: string
        }
        Insert: {
          alias_pattern: string
          created_at?: string
          id?: string
          merchant_id: string
          user_id: string
        }
        Update: {
          alias_pattern?: string
          created_at?: string
          id?: string
          merchant_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "merchant_aliases_merchant_fkey"
            columns: ["user_id", "merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["user_id", "id"]
          },
        ]
      }
      merchants: {
        Row: {
          created_at: string
          id: string
          name: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      monthly_budgets: {
        Row: {
          created_at: string
          id: string
          month: number
          updated_at: string
          user_id: string
          year: number
        }
        Insert: {
          created_at?: string
          id?: string
          month: number
          updated_at?: string
          user_id: string
          year: number
        }
        Update: {
          created_at?: string
          id?: string
          month?: number
          updated_at?: string
          user_id?: string
          year?: number
        }
        Relationships: []
      }
      paycheck_allocations: {
        Row: {
          allocation_type: Database["public"]["Enums"]["allocation_type"]
          amount_cents: number
          bucket_id: string | null
          created_at: string
          debt_id: string | null
          goal_id: string | null
          id: string
          label: string
          paycheck_id: string
          recurring_bill_id: string | null
          status: Database["public"]["Enums"]["allocation_status"]
          updated_at: string
          user_id: string
        }
        Insert: {
          allocation_type?: Database["public"]["Enums"]["allocation_type"]
          amount_cents: number
          bucket_id?: string | null
          created_at?: string
          debt_id?: string | null
          goal_id?: string | null
          id?: string
          label: string
          paycheck_id: string
          recurring_bill_id?: string | null
          status?: Database["public"]["Enums"]["allocation_status"]
          updated_at?: string
          user_id: string
        }
        Update: {
          allocation_type?: Database["public"]["Enums"]["allocation_type"]
          amount_cents?: number
          bucket_id?: string | null
          created_at?: string
          debt_id?: string | null
          goal_id?: string | null
          id?: string
          label?: string
          paycheck_id?: string
          recurring_bill_id?: string | null
          status?: Database["public"]["Enums"]["allocation_status"]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "paycheck_allocations_bucket_id_fkey"
            columns: ["bucket_id"]
            isOneToOne: false
            referencedRelation: "budget_buckets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "paycheck_allocations_debt_id_fkey"
            columns: ["debt_id"]
            isOneToOne: false
            referencedRelation: "debts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "paycheck_allocations_goal_id_fkey"
            columns: ["goal_id"]
            isOneToOne: false
            referencedRelation: "goals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "paycheck_allocations_paycheck_id_fkey"
            columns: ["paycheck_id"]
            isOneToOne: false
            referencedRelation: "paychecks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "paycheck_allocations_recurring_bill_id_fkey"
            columns: ["recurring_bill_id"]
            isOneToOne: false
            referencedRelation: "recurring_bills"
            referencedColumns: ["id"]
          },
        ]
      }
      paycheck_schedules: {
        Row: {
          amount_cents: number
          anchor_date: string
          cadence: Database["public"]["Enums"]["paycheck_cadence"]
          created_at: string
          id: string
          is_active: boolean
          name: string
          pay_day: number | null
          second_pay_day: number | null
          updated_at: string
          user_id: string
          weekend_rule: string
        }
        Insert: {
          amount_cents: number
          anchor_date: string
          cadence?: Database["public"]["Enums"]["paycheck_cadence"]
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          pay_day?: number | null
          second_pay_day?: number | null
          updated_at?: string
          user_id: string
          weekend_rule?: string
        }
        Update: {
          amount_cents?: number
          anchor_date?: string
          cadence?: Database["public"]["Enums"]["paycheck_cadence"]
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          pay_day?: number | null
          second_pay_day?: number | null
          updated_at?: string
          user_id?: string
          weekend_rule?: string
        }
        Relationships: []
      }
      password_reset_grants: {
        Row: {
          consumed_at: string | null
          created_at: string
          token_hash: string
          user_id: string
        }
        Insert: {
          consumed_at?: string | null
          created_at?: string
          token_hash: string
          user_id: string
        }
        Update: {
          consumed_at?: string | null
          created_at?: string
          token_hash?: string
          user_id?: string
        }
        Relationships: []
      }
      paychecks: {
        Row: {
          actual_amount_cents: number | null
          amount_cents: number
          created_at: string
          expected_amount_cents: number
          expected_on: string
          id: string
          is_third_paycheck: boolean
          received_on: string | null
          schedule_id: string
          status: Database["public"]["Enums"]["paycheck_status"]
          updated_at: string
          user_id: string
        }
        Insert: {
          actual_amount_cents?: number | null
          amount_cents: number
          created_at?: string
          expected_amount_cents?: number
          expected_on: string
          id?: string
          is_third_paycheck?: boolean
          received_on?: string | null
          schedule_id: string
          status?: Database["public"]["Enums"]["paycheck_status"]
          updated_at?: string
          user_id: string
        }
        Update: {
          actual_amount_cents?: number | null
          amount_cents?: number
          created_at?: string
          expected_amount_cents?: number
          expected_on?: string
          id?: string
          is_third_paycheck?: boolean
          received_on?: string | null
          schedule_id?: string
          status?: Database["public"]["Enums"]["paycheck_status"]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "paychecks_schedule_fkey"
            columns: ["user_id", "schedule_id"]
            isOneToOne: false
            referencedRelation: "paycheck_schedules"
            referencedColumns: ["user_id", "id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          display_name: string | null
          id: string
          onboarded_at: string | null
          required_cash_buffer_cents: number
          timezone: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          display_name?: string | null
          id: string
          onboarded_at?: string | null
          required_cash_buffer_cents?: number
          timezone?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          display_name?: string | null
          id?: string
          onboarded_at?: string | null
          required_cash_buffer_cents?: number
          timezone?: string
          updated_at?: string
        }
        Relationships: []
      }
      rate_limit_windows: {
        Row: {
          kind: string
          request_count: number
          user_id: string
          window_started_at: string
        }
        Insert: {
          kind: string
          request_count?: number
          user_id: string
          window_started_at?: string
        }
        Update: {
          kind?: string
          request_count?: number
          user_id?: string
          window_started_at?: string
        }
        Relationships: []
      }
      recurring_bills: {
        Row: {
          amount_cents: number
          amount_kind: string
          assignment_strategy: string
          bucket_id: string | null
          created_at: string
          default_category_id: string | null
          due_day_of_month: number | null
          due_month: number | null
          estimated_cents: number | null
          frequency: string
          funding_schedule_id: string | null
          id: string
          is_active: boolean
          is_autopay: boolean
          is_committed: boolean
          is_essential: boolean
          name: string
          payment_account_id: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          amount_cents: number
          amount_kind?: string
          assignment_strategy?: string
          bucket_id?: string | null
          created_at?: string
          default_category_id?: string | null
          due_day_of_month?: number | null
          due_month?: number | null
          estimated_cents?: number | null
          frequency?: string
          funding_schedule_id?: string | null
          id?: string
          is_active?: boolean
          is_autopay?: boolean
          is_committed?: boolean
          is_essential?: boolean
          name: string
          payment_account_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          amount_cents?: number
          amount_kind?: string
          assignment_strategy?: string
          bucket_id?: string | null
          created_at?: string
          default_category_id?: string | null
          due_day_of_month?: number | null
          due_month?: number | null
          estimated_cents?: number | null
          frequency?: string
          funding_schedule_id?: string | null
          id?: string
          is_active?: boolean
          is_autopay?: boolean
          is_committed?: boolean
          is_essential?: boolean
          name?: string
          payment_account_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "recurring_bills_bucket_id_fkey"
            columns: ["bucket_id"]
            isOneToOne: false
            referencedRelation: "budget_buckets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recurring_bills_default_category_id_fkey"
            columns: ["default_category_id"]
            isOneToOne: false
            referencedRelation: "transaction_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recurring_bills_funding_schedule_fkey"
            columns: ["user_id", "funding_schedule_id"]
            isOneToOne: false
            referencedRelation: "paycheck_schedules"
            referencedColumns: ["user_id", "id"]
          },
          {
            foreignKeyName: "recurring_bills_payment_account_fkey"
            columns: ["user_id", "payment_account_id"]
            isOneToOne: false
            referencedRelation: "financial_accounts"
            referencedColumns: ["user_id", "id"]
          },
        ]
      }
      reimbursements: {
        Row: {
          amount_cents: number
          created_at: string
          description: string | null
          expected_cents: number
          expected_on: string | null
          id: string
          original_transaction_id: string | null
          received_cents: number
          received_on: string | null
          status: Database["public"]["Enums"]["reimbursement_status"]
          updated_at: string
          user_id: string
        }
        Insert: {
          amount_cents: number
          created_at?: string
          description?: string | null
          expected_cents: number
          expected_on?: string | null
          id?: string
          original_transaction_id?: string | null
          received_cents?: number
          received_on?: string | null
          status?: Database["public"]["Enums"]["reimbursement_status"]
          updated_at?: string
          user_id: string
        }
        Update: {
          amount_cents?: number
          created_at?: string
          description?: string | null
          expected_cents?: number
          expected_on?: string | null
          id?: string
          original_transaction_id?: string | null
          received_cents?: number
          received_on?: string | null
          status?: Database["public"]["Enums"]["reimbursement_status"]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reimbursements_original_transaction_id_fkey"
            columns: ["original_transaction_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["id"]
          },
        ]
      }
      transaction_categories: {
        Row: {
          created_at: string
          id: string
          is_system: boolean
          name: string
          parent_id: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_system?: boolean
          name: string
          parent_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_system?: boolean
          name?: string
          parent_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "transaction_categories_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "transaction_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      transactions: {
        Row: {
          account_id: string
          amount_cents: number
          bucket_id: string | null
          category_id: string | null
          created_at: string
          dedup_hash: string | null
          description: string | null
          external_id: string | null
          id: string
          import_id: string | null
          import_row_id: string | null
          is_excluded_from_spending: boolean
          merchant_id: string | null
          occurred_at: string
          raw_description: string | null
          source: Database["public"]["Enums"]["record_source"]
          status: Database["public"]["Enums"]["transaction_status"]
          transaction_type: Database["public"]["Enums"]["transaction_type"]
          transfer_pair_id: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          account_id: string
          amount_cents: number
          bucket_id?: string | null
          category_id?: string | null
          created_at?: string
          dedup_hash?: string | null
          description?: string | null
          external_id?: string | null
          id?: string
          import_id?: string | null
          import_row_id?: string | null
          is_excluded_from_spending?: boolean
          merchant_id?: string | null
          occurred_at: string
          raw_description?: string | null
          source?: Database["public"]["Enums"]["record_source"]
          status?: Database["public"]["Enums"]["transaction_status"]
          transaction_type: Database["public"]["Enums"]["transaction_type"]
          transfer_pair_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          account_id?: string
          amount_cents?: number
          bucket_id?: string | null
          category_id?: string | null
          created_at?: string
          dedup_hash?: string | null
          description?: string | null
          external_id?: string | null
          id?: string
          import_id?: string | null
          import_row_id?: string | null
          is_excluded_from_spending?: boolean
          merchant_id?: string | null
          occurred_at?: string
          raw_description?: string | null
          source?: Database["public"]["Enums"]["record_source"]
          status?: Database["public"]["Enums"]["transaction_status"]
          transaction_type?: Database["public"]["Enums"]["transaction_type"]
          transfer_pair_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "transactions_account_fkey"
            columns: ["user_id", "account_id"]
            isOneToOne: false
            referencedRelation: "financial_accounts"
            referencedColumns: ["user_id", "id"]
          },
          {
            foreignKeyName: "transactions_bucket_fkey"
            columns: ["user_id", "bucket_id"]
            isOneToOne: false
            referencedRelation: "budget_buckets"
            referencedColumns: ["user_id", "id"]
          },
          {
            foreignKeyName: "transactions_import_fkey"
            columns: ["user_id", "import_id"]
            isOneToOne: false
            referencedRelation: "imported_files"
            referencedColumns: ["user_id", "id"]
          },
          {
            foreignKeyName: "transactions_import_row_id_fkey"
            columns: ["import_row_id"]
            isOneToOne: false
            referencedRelation: "import_rows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_merchant_fkey"
            columns: ["user_id", "merchant_id"]
            isOneToOne: false
            referencedRelation: "merchants"
            referencedColumns: ["user_id", "id"]
          },
          {
            foreignKeyName: "transactions_transfer_pair_fkey"
            columns: ["user_id", "transfer_pair_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["user_id", "id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      account_role_fits_type: {
        Args: {
          p_account_type: Database["public"]["Enums"]["account_type"]
          p_role: Database["public"]["Enums"]["account_role"]
        }
        Returns: boolean
      }
      default_account_role: {
        Args: { p_account_type: Database["public"]["Enums"]["account_type"] }
        Returns: Database["public"]["Enums"]["account_role"]
      }
      ensure_monthly_period: {
        Args: { p_month: number; p_user_id: string; p_year: number }
        Returns: string
      }
      save_budget_bucket: {
        Args: {
          p_bucket_id?: string
          p_bucket_type: Database["public"]["Enums"]["bucket_type"]
          p_cap_type: Database["public"]["Enums"]["cap_type"]
          p_month: number
          p_monthly_target_cents: number
          p_name: string
          p_year: number
        }
        Returns: string
      }
      save_goal: {
        Args: {
          p_current_cents: number
          p_funding_bucket_id?: string
          p_goal_id?: string
          p_goal_type: Database["public"]["Enums"]["goal_type"]
          p_name: string
          p_linked_debt_id?: string
          p_priority: number
          p_target_cents: number
          p_target_date?: string
        }
        Returns: string
      }
      commit_import_batch: {
        Args: { p_batch: Json }
        Returns: Json
      }
      complete_statement_onboarding: {
        Args: { p_batch: Json; p_month: number; p_plan: Json; p_year: number }
        Returns: Json
      }
      begin_password_reset_grant: {
        Args: { p_token_hash: string }
        Returns: boolean
      }
      consume_password_reset_grant: {
        Args: { p_token_hash: string }
        Returns: boolean
      }
      consume_rate_limit: {
        Args: { p_kind: string }
        Returns: boolean
      }
      correct_transactions: {
        Args: { p_changes: Json; p_ids: string[]; p_rule?: Json | null }
        Returns: number
      }
      delete_import_batch: {
        Args: { p_import_id: string }
        Returns: number
      }
      delete_own_account: {
        Args: { p_password: string; p_reason: string }
        Returns: string
      }
      release_password_reset_grant: {
        Args: { p_token_hash: string }
        Returns: boolean
      }
      save_setup_plan: {
        Args: { p_month: number; p_plan: Json; p_year: number }
        Returns: string
      }
      save_financial_account: {
        Args: {
          p_account_id?: string
          p_account_type: Database["public"]["Enums"]["account_type"]
          p_balance_cents?: number
          p_institution_name?: string
          p_masked_identifier?: string
          p_name: string
          p_role: Database["public"]["Enums"]["account_role"]
        }
        Returns: string
      }
      set_budget_bucket_archived: {
        Args: { p_archived: boolean; p_bucket_id: string }
        Returns: string
      }
      set_financial_account_closed: {
        Args: { p_account_id: string; p_closed: boolean }
        Returns: undefined
      }
      set_goal_status: {
        Args: {
          p_goal_id: string
          p_status: Database["public"]["Enums"]["goal_status"]
        }
        Returns: string
      }
    }
    Enums: {
      account_role:
        | "spending"
        | "bills"
        | "reserve"
        | "emergency"
        | "external_bill_pay"
        | "debt"
        | "investment"
      account_type:
        | "checking"
        | "savings"
        | "hysa"
        | "credit_card"
        | "loan"
        | "mortgage"
        | "investment"
        | "retirement"
        | "cash"
        | "other"
      allocation_status:
        | "planned"
        | "reserved"
        | "transferred"
        | "paid"
        | "reconciled"
      allocation_type:
        | "bill"
        | "minimum_debt"
        | "extra_debt"
        | "savings"
        | "goal"
        | "spending"
        | "buffer"
      bucket_type: "essential" | "discretionary" | "debt" | "savings" | "goal"
      budget_period_type: "monthly" | "paycheck"
      cap_type: "none" | "soft" | "hard"
      categorization_match_type: "contains" | "regex" | "exact"
      debt_payment_type: "minimum" | "extra"
      goal_status: "active" | "paused" | "completed" | "cancelled"
      goal_type:
        | "emergency_fund"
        | "debt_payoff"
        | "promo_payoff"
        | "sinking_fund"
        | "future_purchase"
        | "retirement"
        | "investment"
        | "travel"
        | "home_maintenance"
        | "custom"
      import_file_status:
        | "uploaded"
        | "processing"
        | "preview"
        | "committed"
        | "failed"
      import_row_status:
        | "pending"
        | "duplicate"
        | "committed"
        | "rejected"
        | "skipped"
      paycheck_cadence:
        | "biweekly"
        | "semimonthly"
        | "monthly"
        | "irregular"
        | "manual"
      paycheck_status: "expected" | "received" | "skipped"
      record_source: "manual" | "csv" | "plaid"
      reimbursement_status: "pending" | "received" | "cancelled"
      rollover_policy: "expire" | "roll" | "to_debt" | "to_savings"
      transaction_status: "pending" | "settled" | "void" | "pending_categorization"
      transaction_type:
        | "purchase"
        | "income"
        | "transfer_in"
        | "transfer_out"
        | "credit_card_payment"
        | "debt_payment"
        | "refund"
        | "fee"
        | "interest"
        | "reimbursement"
        | "cash_withdrawal"
        | "other"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      account_role: [
        "spending",
        "bills",
        "reserve",
        "emergency",
        "external_bill_pay",
        "debt",
        "investment",
      ],
      account_type: [
        "checking",
        "savings",
        "hysa",
        "credit_card",
        "loan",
        "mortgage",
        "investment",
        "retirement",
        "cash",
        "other",
      ],
      allocation_status: [
        "planned",
        "reserved",
        "transferred",
        "paid",
        "reconciled",
      ],
      allocation_type: [
        "bill",
        "minimum_debt",
        "extra_debt",
        "savings",
        "goal",
        "spending",
        "buffer",
      ],
      bucket_type: ["essential", "discretionary", "debt", "savings", "goal"],
      budget_period_type: ["monthly", "paycheck"],
      cap_type: ["none", "soft", "hard"],
      categorization_match_type: ["contains", "regex", "exact"],
      debt_payment_type: ["minimum", "extra"],
      goal_status: ["active", "paused", "completed", "cancelled"],
      goal_type: [
        "emergency_fund",
        "debt_payoff",
        "promo_payoff",
        "sinking_fund",
        "future_purchase",
        "retirement",
        "investment",
        "travel",
        "home_maintenance",
        "custom",
      ],
      import_file_status: [
        "uploaded",
        "processing",
        "preview",
        "committed",
        "failed",
      ],
      import_row_status: [
        "pending",
        "duplicate",
        "committed",
        "rejected",
        "skipped",
      ],
      paycheck_cadence: [
        "biweekly",
        "semimonthly",
        "monthly",
        "irregular",
        "manual",
      ],
      paycheck_status: ["expected", "received", "skipped"],
      record_source: ["manual", "csv", "plaid"],
      reimbursement_status: ["pending", "received", "cancelled"],
      rollover_policy: ["expire", "roll", "to_debt", "to_savings"],
      transaction_status: [
        "pending",
        "settled",
        "void",
        "pending_categorization",
      ],
      transaction_type: [
        "purchase",
        "income",
        "transfer_in",
        "transfer_out",
        "credit_card_payment",
        "debt_payment",
        "refund",
        "fee",
        "interest",
        "reimbursement",
        "cash_withdrawal",
        "other",
      ],
    },
  },
} as const
