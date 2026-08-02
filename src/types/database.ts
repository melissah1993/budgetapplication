export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          display_name: string | null;
          timezone: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          display_name?: string | null;
          timezone?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          display_name?: string | null;
          timezone?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      financial_accounts: {
        Row: {
          id: string;
          user_id: string;
          name: string;
          account_type: Database["public"]["Enums"]["account_type"];
          masked_identifier: string | null;
          current_balance_cents: number;
          is_emergency_savings: boolean;
          is_active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          name: string;
          account_type: Database["public"]["Enums"]["account_type"];
          masked_identifier?: string | null;
          current_balance_cents?: number;
          is_emergency_savings?: boolean;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          name?: string;
          account_type?: Database["public"]["Enums"]["account_type"];
          masked_identifier?: string | null;
          current_balance_cents?: number;
          is_emergency_savings?: boolean;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      transaction_categories: {
        Row: {
          id: string;
          user_id: string;
          name: string;
          parent_id: string | null;
          is_system: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          name: string;
          parent_id?: string | null;
          is_system?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          name?: string;
          parent_id?: string | null;
          is_system?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      category_rules: {
        Row: {
          id: string;
          user_id: string;
          category_id: string;
          match_pattern: string;
          priority: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          category_id: string;
          match_pattern: string;
          priority?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          category_id?: string;
          match_pattern?: string;
          priority?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      transactions: {
        Row: {
          id: string;
          user_id: string;
          account_id: string;
          category_id: string | null;
          transaction_type: Database["public"]["Enums"]["transaction_type"];
          amount_cents: number;
          occurred_at: string;
          description: string | null;
          transfer_pair_id: string | null;
          import_row_id: string | null;
          dedup_hash: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          account_id: string;
          category_id?: string | null;
          transaction_type: Database["public"]["Enums"]["transaction_type"];
          amount_cents: number;
          occurred_at: string;
          description?: string | null;
          transfer_pair_id?: string | null;
          import_row_id?: string | null;
          dedup_hash?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          account_id?: string;
          category_id?: string | null;
          transaction_type?: Database["public"]["Enums"]["transaction_type"];
          amount_cents?: number;
          occurred_at?: string;
          description?: string | null;
          transfer_pair_id?: string | null;
          import_row_id?: string | null;
          dedup_hash?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      recurring_bills: {
        Row: {
          id: string;
          user_id: string;
          name: string;
          amount_cents: number;
          due_day_of_month: number | null;
          is_committed: boolean;
          is_active: boolean;
          default_category_id: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          name: string;
          amount_cents: number;
          due_day_of_month?: number | null;
          is_committed?: boolean;
          is_active?: boolean;
          default_category_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          name?: string;
          amount_cents?: number;
          due_day_of_month?: number | null;
          is_committed?: boolean;
          is_active?: boolean;
          default_category_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      paycheck_schedules: {
        Row: {
          id: string;
          user_id: string;
          name: string;
          anchor_date: string;
          amount_cents: number;
          is_active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          name?: string;
          anchor_date: string;
          amount_cents: number;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          name?: string;
          anchor_date?: string;
          amount_cents?: number;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      paychecks: {
        Row: {
          id: string;
          user_id: string;
          schedule_id: string;
          expected_on: string;
          received_on: string | null;
          amount_cents: number;
          is_third_paycheck: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          schedule_id: string;
          expected_on: string;
          received_on?: string | null;
          amount_cents: number;
          is_third_paycheck?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          schedule_id?: string;
          expected_on?: string;
          received_on?: string | null;
          amount_cents?: number;
          is_third_paycheck?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      paycheck_allocations: {
        Row: {
          id: string;
          user_id: string;
          paycheck_id: string;
          recurring_bill_id: string | null;
          label: string;
          amount_cents: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          paycheck_id: string;
          recurring_bill_id?: string | null;
          label: string;
          amount_cents: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          paycheck_id?: string;
          recurring_bill_id?: string | null;
          label?: string;
          amount_cents?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      debts: {
        Row: {
          id: string;
          user_id: string;
          account_id: string | null;
          name: string;
          balance_cents: number;
          apr_basis_points: number;
          minimum_payment_cents: number;
          is_active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          account_id?: string | null;
          name: string;
          balance_cents: number;
          apr_basis_points: number;
          minimum_payment_cents: number;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          account_id?: string | null;
          name?: string;
          balance_cents?: number;
          apr_basis_points?: number;
          minimum_payment_cents?: number;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      debt_promotions: {
        Row: {
          id: string;
          user_id: string;
          debt_id: string;
          balance_cents: number;
          promo_apr_basis_points: number;
          expires_on: string;
          is_deferred_interest: boolean;
          description: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          debt_id: string;
          balance_cents: number;
          promo_apr_basis_points?: number;
          expires_on: string;
          is_deferred_interest?: boolean;
          description?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          debt_id?: string;
          balance_cents?: number;
          promo_apr_basis_points?: number;
          expires_on?: string;
          is_deferred_interest?: boolean;
          description?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      debt_payments: {
        Row: {
          id: string;
          user_id: string;
          debt_id: string;
          transaction_id: string | null;
          amount_cents: number;
          payment_type: Database["public"]["Enums"]["debt_payment_type"];
          paid_on: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          debt_id: string;
          transaction_id?: string | null;
          amount_cents: number;
          payment_type: Database["public"]["Enums"]["debt_payment_type"];
          paid_on: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          debt_id?: string;
          transaction_id?: string | null;
          amount_cents?: number;
          payment_type?: Database["public"]["Enums"]["debt_payment_type"];
          paid_on?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      monthly_budgets: {
        Row: {
          id: string;
          user_id: string;
          year: number;
          month: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          year: number;
          month: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          year?: number;
          month?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      budget_categories: {
        Row: {
          id: string;
          user_id: string;
          budget_id: string;
          category_id: string;
          allocated_cents: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          budget_id: string;
          category_id: string;
          allocated_cents?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          budget_id?: string;
          category_id?: string;
          allocated_cents?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      savings_goals: {
        Row: {
          id: string;
          user_id: string;
          name: string;
          target_cents: number;
          current_cents: number;
          is_emergency: boolean;
          target_date: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          name: string;
          target_cents: number;
          current_cents?: number;
          is_emergency?: boolean;
          target_date?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          name?: string;
          target_cents?: number;
          current_cents?: number;
          is_emergency?: boolean;
          target_date?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      goal_contributions: {
        Row: {
          id: string;
          user_id: string;
          goal_id: string;
          amount_cents: number;
          contributed_on: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          goal_id: string;
          amount_cents: number;
          contributed_on: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          goal_id?: string;
          amount_cents?: number;
          contributed_on?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      reimbursements: {
        Row: {
          id: string;
          user_id: string;
          description: string | null;
          amount_cents: number;
          status: Database["public"]["Enums"]["reimbursement_status"];
          expected_on: string | null;
          received_on: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          description?: string | null;
          amount_cents: number;
          status?: Database["public"]["Enums"]["reimbursement_status"];
          expected_on?: string | null;
          received_on?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          description?: string | null;
          amount_cents?: number;
          status?: Database["public"]["Enums"]["reimbursement_status"];
          expected_on?: string | null;
          received_on?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      imported_files: {
        Row: {
          id: string;
          user_id: string;
          filename: string;
          content_type: string | null;
          row_count: number;
          status: Database["public"]["Enums"]["import_file_status"];
          error_message: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          filename: string;
          content_type?: string | null;
          row_count?: number;
          status?: Database["public"]["Enums"]["import_file_status"];
          error_message?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          filename?: string;
          content_type?: string | null;
          row_count?: number;
          status?: Database["public"]["Enums"]["import_file_status"];
          error_message?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      import_rows: {
        Row: {
          id: string;
          user_id: string;
          file_id: string;
          row_number: number;
          raw_data: Json;
          normalized_data: Json | null;
          dedup_hash: string | null;
          status: Database["public"]["Enums"]["import_row_status"];
          transaction_id: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          file_id: string;
          row_number: number;
          raw_data: Json;
          normalized_data?: Json | null;
          dedup_hash?: string | null;
          status?: Database["public"]["Enums"]["import_row_status"];
          transaction_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          file_id?: string;
          row_number?: number;
          raw_data?: Json;
          normalized_data?: Json | null;
          dedup_hash?: string | null;
          status?: Database["public"]["Enums"]["import_row_status"];
          transaction_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: {
      account_type: "checking" | "savings" | "credit_card" | "cash" | "other";
      transaction_type:
        | "income"
        | "expense"
        | "transfer_out"
        | "transfer_in"
        | "credit_card_purchase"
        | "credit_card_payment"
        | "reimbursement";
      reimbursement_status: "pending" | "received" | "cancelled";
      import_file_status:
        | "uploaded"
        | "processing"
        | "preview"
        | "committed"
        | "failed";
      import_row_status:
        | "pending"
        | "duplicate"
        | "committed"
        | "rejected"
        | "skipped";
      debt_payment_type: "minimum" | "extra";
    };
    CompositeTypes: Record<string, never>;
  };
};

export type Tables<T extends keyof Database["public"]["Tables"]> =
  Database["public"]["Tables"][T]["Row"];

export type Enums<T extends keyof Database["public"]["Enums"]> =
  Database["public"]["Enums"][T];
