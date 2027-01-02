
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "audit_log": {
                  Row: {
                    "action": string,"actor": string | null,"after": Json | null,"before": Json | null,"created_at": string,"created_by": string | null,"entity": string,"entity_id": string | null,"id": string,"shop_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor"?: string | null,"after"?: Json | null,"before"?: Json | null,"created_at"?: string,"created_by"?: string | null,"entity": string,"entity_id"?: string | null,"id"?: string,"shop_id"?: string | null
                  }
                  Update: {
                    "action"?: string,"actor"?: string | null,"after"?: Json | null,"before"?: Json | null,"created_at"?: string,"created_by"?: string | null,"entity"?: string,"entity_id"?: string | null,"id"?: string,"shop_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "audit_log_shop_id_fkey"
      columns: ["shop_id"]
isOneToOne: false
      referencedRelation: "shops"
      referencedColumns: ["id"]
    }
                  ]
                },"business_rules": {
                  Row: {
                    "created_at": string,"created_by": string | null,"id": string,"key": string,"shop_id": string | null,"updated_at": string,"updated_by": string | null,"value": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"key": string,"shop_id"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"value": NonNullable<Json>
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"key"?: string,"shop_id"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"value"?: NonNullable<Json>
                  }
                  Relationships: [
                    {
      foreignKeyName: "business_rules_shop_id_fkey"
      columns: ["shop_id"]
isOneToOne: false
      referencedRelation: "shops"
      referencedColumns: ["id"]
    }
                  ]
                },"cash_closes": {
                  Row: {
                    "business_date": string,"counted_cash_paisa": number,"created_at": string,"created_by": string | null,"expected_cash_paisa": number,"id": string,"note": string | null,"shop_id": string,"staff_id": string,"submitted_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "business_date": string,"counted_cash_paisa": number,"created_at"?: string,"created_by"?: string | null,"expected_cash_paisa": number,"id"?: string,"note"?: string | null,"shop_id": string,"staff_id": string,"submitted_at"?: string
                  }
                  Update: {
                    "business_date"?: string,"counted_cash_paisa"?: number,"created_at"?: string,"created_by"?: string | null,"expected_cash_paisa"?: number,"id"?: string,"note"?: string | null,"shop_id"?: string,"staff_id"?: string,"submitted_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "cash_closes_shop_id_fkey"
      columns: ["shop_id"]
isOneToOne: false
      referencedRelation: "shops"
      referencedColumns: ["id"]
    }
                  ]
                },"categories": {
                  Row: {
                    "created_at": string,"created_by": string | null,"id": string,"is_active": boolean,"is_demo": boolean,"name": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"is_active"?: boolean,"is_demo"?: boolean,"name": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"is_active"?: boolean,"is_demo"?: boolean,"name"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"companies": {
                  Row: {
                    "created_at": string,"created_by": string | null,"id": string,"is_active": boolean,"name": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"is_active"?: boolean,"name": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"is_active"?: boolean,"name"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"company_return_items": {
                  Row: {
                    "company_return_id": string,"created_at": string,"created_by": string | null,"id": string,"product_id": string,"qty": number,"unit_cost_paisa": number
                  }
                  ComputedFields: never
                  Insert: {
                    "company_return_id": string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"product_id": string,"qty": number,"unit_cost_paisa": number
                  }
                  Update: {
                    "company_return_id"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"product_id"?: string,"qty"?: number,"unit_cost_paisa"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "company_return_items_company_return_id_fkey"
      columns: ["company_return_id"]
isOneToOne: false
      referencedRelation: "company_returns"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "company_return_items_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    }
                  ]
                },"company_returns": {
                  Row: {
                    "created_at": string,"created_by": string | null,"depot_shop_id": string,"id": string,"note": string | null,"return_no": number,"supplier_name": string | null,"total_cost_paisa": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"depot_shop_id": string,"id"?: string,"note"?: string | null,"return_no": number,"supplier_name"?: string | null,"total_cost_paisa"?: number
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"depot_shop_id"?: string,"id"?: string,"note"?: string | null,"return_no"?: number,"supplier_name"?: string | null,"total_cost_paisa"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "company_returns_depot_shop_id_fkey"
      columns: ["depot_shop_id"]
isOneToOne: false
      referencedRelation: "shops"
      referencedColumns: ["id"]
    }
                  ]
                },"customer_ledger_entries": {
                  Row: {
                    "amount_paisa": number,"created_at": string,"created_by": string | null,"customer_id": string,"id": string,"method": Database["public"]['Enums']["collect_method"] | null,"note": string | null,"ref_id": string | null,"ref_table": string | null,"seq": number,"shop_id": string,"type": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_paisa": number,"created_at"?: string,"created_by"?: string | null,"customer_id": string,"id"?: string,"method"?: Database["public"]['Enums']["collect_method"] | null,"note"?: string | null,"ref_id"?: string | null,"ref_table"?: string | null,"seq"?: never,"shop_id": string,"type": string
                  }
                  Update: {
                    "amount_paisa"?: number,"created_at"?: string,"created_by"?: string | null,"customer_id"?: string,"id"?: string,"method"?: Database["public"]['Enums']["collect_method"] | null,"note"?: string | null,"ref_id"?: string | null,"ref_table"?: string | null,"seq"?: never,"shop_id"?: string,"type"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "customer_ledger_entries_customer_id_fkey"
      columns: ["customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "customer_ledger_entries_shop_id_fkey"
      columns: ["shop_id"]
isOneToOne: false
      referencedRelation: "shops"
      referencedColumns: ["id"]
    }
                  ]
                },"customer_payments": {
                  Row: {
                    "amount_paisa": number,"business_date": string,"created_at": string,"created_by": string | null,"customer_id": string,"id": string,"method": Database["public"]['Enums']["collect_method"],"receipt_no": number,"reference": string | null,"sale_id": string | null,"shop_id": string,"staff_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_paisa": number,"business_date": string,"created_at"?: string,"created_by"?: string | null,"customer_id": string,"id"?: string,"method": Database["public"]['Enums']["collect_method"],"receipt_no": number,"reference"?: string | null,"sale_id"?: string | null,"shop_id": string,"staff_id": string
                  }
                  Update: {
                    "amount_paisa"?: number,"business_date"?: string,"created_at"?: string,"created_by"?: string | null,"customer_id"?: string,"id"?: string,"method"?: Database["public"]['Enums']["collect_method"],"receipt_no"?: number,"reference"?: string | null,"sale_id"?: string | null,"shop_id"?: string,"staff_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "customer_payments_customer_id_fkey"
      columns: ["customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "customer_payments_sale_id_fkey"
      columns: ["sale_id"]
isOneToOne: false
      referencedRelation: "sales"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "customer_payments_shop_id_fkey"
      columns: ["shop_id"]
isOneToOne: false
      referencedRelation: "shops"
      referencedColumns: ["id"]
    }
                  ]
                },"customer_return_items": {
                  Row: {
                    "condition": string,"created_at": string,"created_by": string | null,"id": string,"product_id": string,"qty": number,"return_id": string,"sale_item_id": string,"unit_cost_paisa": number,"unit_price_paisa": number,"refund_paisa": number
                  }
                  ComputedFields: never
                  Insert: {
                    "condition": string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"product_id": string,"qty": number,"return_id": string,"sale_item_id": string,"unit_cost_paisa": number,"unit_price_paisa": number,"refund_paisa": number
                  }
                  Update: {
                    "condition"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"product_id"?: string,"qty"?: number,"return_id"?: string,"sale_item_id"?: string,"unit_cost_paisa"?: number,"unit_price_paisa"?: number,"refund_paisa"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "customer_return_items_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "customer_return_items_return_id_fkey"
      columns: ["return_id"]
isOneToOne: false
      referencedRelation: "customer_returns"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "customer_return_items_sale_item_id_fkey"
      columns: ["sale_item_id"]
isOneToOne: false
      referencedRelation: "sale_items"
      referencedColumns: ["id"]
    }
                  ]
                },"customer_returns": {
                  Row: {
                    "created_at": string,"created_by": string | null,"customer_id": string | null,"decided_at": string | null,"decided_business_date": string | null,"decided_by": string | null,"decision_note": string | null,"id": string,"note": string | null,"refund_method": string,"refund_total_paisa": number,"requested_by": string,"return_no": number,"sale_id": string,"shop_id": string,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"customer_id"?: string | null,"decided_at"?: string | null,"decided_business_date"?: string | null,"decided_by"?: string | null,"decision_note"?: string | null,"id"?: string,"note"?: string | null,"refund_method": string,"refund_total_paisa"?: number,"requested_by": string,"return_no": number,"sale_id": string,"shop_id": string,"status"?: string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"customer_id"?: string | null,"decided_at"?: string | null,"decided_business_date"?: string | null,"decided_by"?: string | null,"decision_note"?: string | null,"id"?: string,"note"?: string | null,"refund_method"?: string,"refund_total_paisa"?: number,"requested_by"?: string,"return_no"?: number,"sale_id"?: string,"shop_id"?: string,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "customer_returns_customer_id_fkey"
      columns: ["customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "customer_returns_sale_id_fkey"
      columns: ["sale_id"]
isOneToOne: false
      referencedRelation: "sales"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "customer_returns_shop_id_fkey"
      columns: ["shop_id"]
isOneToOne: false
      referencedRelation: "shops"
      referencedColumns: ["id"]
    }
                  ]
                },"customers": {
                  Row: {
                    "address": string | null,"created_at": string,"created_by": string | null,"due_limit_paisa": number | null,"id": string,"is_active": boolean,"name": string,"phone": string,"shop_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string | null,"created_at"?: string,"created_by"?: string | null,"due_limit_paisa"?: number | null,"id"?: string,"is_active"?: boolean,"name": string,"phone": string,"shop_id": string
                  }
                  Update: {
                    "address"?: string | null,"created_at"?: string,"created_by"?: string | null,"due_limit_paisa"?: number | null,"id"?: string,"is_active"?: boolean,"name"?: string,"phone"?: string,"shop_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "customers_shop_id_fkey"
      columns: ["shop_id"]
isOneToOne: false
      referencedRelation: "shops"
      referencedColumns: ["id"]
    }
                  ]
                },"damage_marks": {
                  Row: {
                    "created_at": string,"created_by": string | null,"id": string,"note": string | null,"product_id": string,"qty": number,"shop_id": string,"unit_cost_paisa": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"note"?: string | null,"product_id": string,"qty": number,"shop_id": string,"unit_cost_paisa": number
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"note"?: string | null,"product_id"?: string,"qty"?: number,"shop_id"?: string,"unit_cost_paisa"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "damage_marks_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "damage_marks_shop_id_fkey"
      columns: ["shop_id"]
isOneToOne: false
      referencedRelation: "shops"
      referencedColumns: ["id"]
    }
                  ]
                },"depot_invoice_items": {
                  Row: {
                    "created_at": string,"created_by": string | null,"id": string,"invoice_id": string,"line_total_paisa": number,"product_id": string,"qty": number,"received_qty": number | null,"unit_cost_paisa": number,"unit_price_paisa": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"invoice_id": string,"line_total_paisa": number,"product_id": string,"qty": number,"received_qty"?: number | null,"unit_cost_paisa": number,"unit_price_paisa": number
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"invoice_id"?: string,"line_total_paisa"?: number,"product_id"?: string,"qty"?: number,"received_qty"?: number | null,"unit_cost_paisa"?: number,"unit_price_paisa"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "depot_invoice_items_invoice_id_fkey"
      columns: ["invoice_id"]
isOneToOne: false
      referencedRelation: "depot_invoices"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "depot_invoice_items_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    }
                  ]
                },"depot_invoices": {
                  Row: {
                    "billing_mode": Database["public"]['Enums']["billing_mode"],"created_at": string,"created_by": string | null,"depot_shop_id": string,"id": string,"invoice_no": number,"note": string | null,"payment_terms_days": number | null,"received_at": string | null,"received_by": string | null,"received_total_paisa": number | null,"shop_id": string,"status": Database["public"]['Enums']["invoice_status"],"total_paisa": number
                  }
                  ComputedFields: never
                  Insert: {
                    "billing_mode": Database["public"]['Enums']["billing_mode"],"created_at"?: string,"created_by"?: string | null,"depot_shop_id": string,"id"?: string,"invoice_no": number,"note"?: string | null,"payment_terms_days"?: number | null,"received_at"?: string | null,"received_by"?: string | null,"received_total_paisa"?: number | null,"shop_id": string,"status"?: Database["public"]['Enums']["invoice_status"],"total_paisa"?: number
                  }
                  Update: {
                    "billing_mode"?: Database["public"]['Enums']["billing_mode"],"created_at"?: string,"created_by"?: string | null,"depot_shop_id"?: string,"id"?: string,"invoice_no"?: number,"note"?: string | null,"payment_terms_days"?: number | null,"received_at"?: string | null,"received_by"?: string | null,"received_total_paisa"?: number | null,"shop_id"?: string,"status"?: Database["public"]['Enums']["invoice_status"],"total_paisa"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "depot_invoices_depot_shop_id_fkey"
      columns: ["depot_shop_id"]
isOneToOne: false
      referencedRelation: "shops"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "depot_invoices_shop_id_fkey"
      columns: ["shop_id"]
isOneToOne: false
      referencedRelation: "shops"
      referencedColumns: ["id"]
    }
                  ]
                },"expenses": {
                  Row: {
                    "amount_paisa": number,"category": string,"created_at": string,"created_by": string | null,"id": string,"note": string | null,"shop_id": string,"spent_on": string,"voided_at": string | null,"voided_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_paisa": number,"category": string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"note"?: string | null,"shop_id": string,"spent_on": string,"voided_at"?: string | null,"voided_by"?: string | null
                  }
                  Update: {
                    "amount_paisa"?: number,"category"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"note"?: string | null,"shop_id"?: string,"spent_on"?: string,"voided_at"?: string | null,"voided_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "expenses_shop_id_fkey"
      columns: ["shop_id"]
isOneToOne: false
      referencedRelation: "shops"
      referencedColumns: ["id"]
    }
                  ]
                },"invoice_shortages": {
                  Row: {
                    "created_at": string,"created_by": string | null,"id": string,"invoice_id": string,"invoice_item_id": string,"note": string | null,"product_id": string,"qty": number,"resolution": string | null,"resolution_note": string | null,"resolved_at": string | null,"resolved_by": string | null,"shop_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"invoice_id": string,"invoice_item_id": string,"note"?: string | null,"product_id": string,"qty": number,"resolution"?: string | null,"resolution_note"?: string | null,"resolved_at"?: string | null,"resolved_by"?: string | null,"shop_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"invoice_id"?: string,"invoice_item_id"?: string,"note"?: string | null,"product_id"?: string,"qty"?: number,"resolution"?: string | null,"resolution_note"?: string | null,"resolved_at"?: string | null,"resolved_by"?: string | null,"shop_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "invoice_shortages_invoice_id_fkey"
      columns: ["invoice_id"]
isOneToOne: false
      referencedRelation: "depot_invoices"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invoice_shortages_invoice_item_id_fkey"
      columns: ["invoice_item_id"]
isOneToOne: false
      referencedRelation: "depot_invoice_items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invoice_shortages_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invoice_shortages_shop_id_fkey"
      columns: ["shop_id"]
isOneToOne: false
      referencedRelation: "shops"
      referencedColumns: ["id"]
    }
                  ]
                },"login_attempts": {
                  Row: {
                    "created_at": string,"created_by": string | null,"id": string,"login": string,"succeeded": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"login": string,"succeeded": boolean
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"login"?: string,"succeeded"?: boolean
                  }
                  Relationships: [
                    
                  ]
                },"pin_attempts": {
                  Row: {
                    "created_at": string,"created_by": string | null,"id": string,"shop_id": string,"succeeded": boolean,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"shop_id": string,"succeeded": boolean,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"shop_id"?: string,"succeeded"?: boolean,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "pin_attempts_shop_id_fkey"
      columns: ["shop_id"]
isOneToOne: false
      referencedRelation: "shops"
      referencedColumns: ["id"]
    }
                  ]
                },"price_approvals": {
                  Row: {
                    "approved_by": string,"created_at": string,"created_by": string | null,"expires_at": string,"id": string,"requested_by": string,"sale_id": string | null,"shop_id": string,"used_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "approved_by": string,"created_at"?: string,"created_by"?: string | null,"expires_at": string,"id"?: string,"requested_by": string,"sale_id"?: string | null,"shop_id": string,"used_at"?: string | null
                  }
                  Update: {
                    "approved_by"?: string,"created_at"?: string,"created_by"?: string | null,"expires_at"?: string,"id"?: string,"requested_by"?: string,"sale_id"?: string | null,"shop_id"?: string,"used_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "price_approvals_shop_id_fkey"
      columns: ["shop_id"]
isOneToOne: false
      referencedRelation: "shops"
      referencedColumns: ["id"]
    }
                  ]
                },"product_price_history": {
                  Row: {
                    "created_at": string,"created_by": string | null,"effective_from": string,"id": string,"product_id": string,"purchase_price_paisa": number,"retail_price_paisa": number,"wholesale_price_paisa": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"effective_from"?: string,"id"?: string,"product_id": string,"purchase_price_paisa": number,"retail_price_paisa": number,"wholesale_price_paisa": number
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"effective_from"?: string,"id"?: string,"product_id"?: string,"purchase_price_paisa"?: number,"retail_price_paisa"?: number,"wholesale_price_paisa"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "product_price_history_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    }
                  ]
                },"products": {
                  Row: {
                    "barcode": string | null,"category_id": string | null,"company_id": string | null,"created_at": string,"created_by": string | null,"id": string,"is_active": boolean,"name": string,"owner_shop_id": string,"purchase_price_paisa": number,"reorder_level": number | null,"retail_price_paisa": number,"unit": string,"updated_at": string,"wholesale_price_paisa": number
                  }
                  ComputedFields: never
                  Insert: {
                    "barcode"?: string | null,"category_id"?: string | null,"company_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_active"?: boolean,"name": string,"owner_shop_id": string,"purchase_price_paisa": number,"reorder_level"?: number | null,"retail_price_paisa": number,"unit"?: string,"updated_at"?: string,"wholesale_price_paisa": number
                  }
                  Update: {
                    "barcode"?: string | null,"category_id"?: string | null,"company_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_active"?: boolean,"name"?: string,"owner_shop_id"?: string,"purchase_price_paisa"?: number,"reorder_level"?: number | null,"retail_price_paisa"?: number,"unit"?: string,"updated_at"?: string,"wholesale_price_paisa"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "products_category_id_fkey"
      columns: ["category_id"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "products_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "products_unit_fkey"
      columns: ["unit"]
isOneToOne: false
      referencedRelation: "units"
      referencedColumns: ["name"]
    },{
      foreignKeyName: "products_owner_shop_id_fkey"
      columns: ["owner_shop_id"]
isOneToOne: false
      referencedRelation: "shops"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "approval_pin_hash": string | null,"created_at": string,"created_by": string | null,"display_name": string,"is_active": boolean,"role": Database["public"]['Enums']["user_role"],"shop_id": string,"user_id": string,"username": string
                  }
                  ComputedFields: never
                  Insert: {
                    "approval_pin_hash"?: string | null,"created_at"?: string,"created_by"?: string | null,"display_name": string,"is_active"?: boolean,"role": Database["public"]['Enums']["user_role"],"shop_id": string,"user_id": string,"username": string
                  }
                  Update: {
                    "approval_pin_hash"?: string | null,"created_at"?: string,"created_by"?: string | null,"display_name"?: string,"is_active"?: boolean,"role"?: Database["public"]['Enums']["user_role"],"shop_id"?: string,"user_id"?: string,"username"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "profiles_shop_id_fkey"
      columns: ["shop_id"]
isOneToOne: false
      referencedRelation: "shops"
      referencedColumns: ["id"]
    }
                  ]
                },"promo_campaign_categories": {
                  Row: {
                    "campaign_id": string,"category_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "campaign_id": string,"category_id": string
                  }
                  Update: {
                    "campaign_id"?: string,"category_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "promo_campaign_categories_campaign_id_fkey"
      columns: ["campaign_id"]
isOneToOne: false
      referencedRelation: "promo_campaigns"
      referencedColumns: ["id"]
    },
                    {
      foreignKeyName: "promo_campaign_categories_category_id_fkey"
      columns: ["category_id"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["id"]
    }
                  ]
                },"promo_campaign_shops": {
                  Row: {
                    "campaign_id": string,"shop_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "campaign_id": string,"shop_id": string
                  }
                  Update: {
                    "campaign_id"?: string,"shop_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "promo_campaign_shops_campaign_id_fkey"
      columns: ["campaign_id"]
isOneToOne: false
      referencedRelation: "promo_campaigns"
      referencedColumns: ["id"]
    },
                    {
      foreignKeyName: "promo_campaign_shops_shop_id_fkey"
      columns: ["shop_id"]
isOneToOne: false
      referencedRelation: "shops"
      referencedColumns: ["id"]
    }
                  ]
                },"promo_campaigns": {
                  Row: {
                    "all_shops": boolean,"amount_paisa": number | null,"code": string,"created_at": string,"created_by": string | null,"ends_on": string | null,"id": string,"is_active": boolean,"kind": string,"max_discount_paisa": number | null,"max_uses": number | null,"min_bill_paisa": number | null,"name": string,"once_per_customer": boolean,"owner_shop_id": string,"percent": number | null,"starts_on": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "all_shops"?: boolean,"amount_paisa"?: number | null,"code": string,"created_at"?: string,"created_by"?: string | null,"ends_on"?: string | null,"id"?: string,"is_active"?: boolean,"kind": string,"max_discount_paisa"?: number | null,"max_uses"?: number | null,"min_bill_paisa"?: number | null,"name": string,"once_per_customer"?: boolean,"owner_shop_id": string,"percent"?: number | null,"starts_on": string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "all_shops"?: boolean,"amount_paisa"?: number | null,"code"?: string,"created_at"?: string,"created_by"?: string | null,"ends_on"?: string | null,"id"?: string,"is_active"?: boolean,"kind"?: string,"max_discount_paisa"?: number | null,"max_uses"?: number | null,"min_bill_paisa"?: number | null,"name"?: string,"once_per_customer"?: boolean,"owner_shop_id"?: string,"percent"?: number | null,"starts_on"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "promo_campaigns_owner_shop_id_fkey"
      columns: ["owner_shop_id"]
isOneToOne: false
      referencedRelation: "shops"
      referencedColumns: ["id"]
    }
                  ]
                },"purchase_items": {
                  Row: {
                    "created_at": string,"created_by": string | null,"id": string,"line_total_paisa": number,"product_id": string,"purchase_id": string,"qty": number,"unit_cost_paisa": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"line_total_paisa": number,"product_id": string,"purchase_id": string,"qty": number,"unit_cost_paisa": number
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"line_total_paisa"?: number,"product_id"?: string,"purchase_id"?: string,"qty"?: number,"unit_cost_paisa"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "purchase_items_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "purchase_items_purchase_id_fkey"
      columns: ["purchase_id"]
isOneToOne: false
      referencedRelation: "purchases"
      referencedColumns: ["id"]
    }
                  ]
                },"purchases": {
                  Row: {
                    "created_at": string,"created_by": string | null,"due_date": string | null,"id": string,"kind": string,"note": string | null,"purchase_no": number,"shop_id": string,"supplier_id": string | null,"supplier_invoice_no": string | null,"supplier_name": string | null,"total_paisa": number,"void_reason": string | null,"voided_at": string | null,"voided_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"due_date"?: string | null,"id"?: string,"kind": string,"note"?: string | null,"purchase_no": number,"shop_id": string,"supplier_id"?: string | null,"supplier_invoice_no"?: string | null,"supplier_name"?: string | null,"total_paisa": number,"void_reason"?: string | null,"voided_at"?: string | null,"voided_by"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"due_date"?: string | null,"id"?: string,"kind"?: string,"note"?: string | null,"purchase_no"?: number,"shop_id"?: string,"supplier_id"?: string | null,"supplier_invoice_no"?: string | null,"supplier_name"?: string | null,"total_paisa"?: number,"void_reason"?: string | null,"voided_at"?: string | null,"voided_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "purchases_shop_id_fkey"
      columns: ["shop_id"]
isOneToOne: false
      referencedRelation: "shops"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "purchases_supplier_id_fkey"
      columns: ["supplier_id"]
isOneToOne: false
      referencedRelation: "suppliers"
      referencedColumns: ["id"]
    }
                  ]
                },"sale_items": {
                  Row: {
                    "business_date": string,"created_at": string,"created_by": string | null,"id": string,"is_incentive": boolean,"line_total_paisa": number,"product_id": string,"product_name": string,"qty": number,"sale_id": string,"shop_id": string,"staff_id": string,"unit_cost_paisa": number,"unit_price_paisa": number,"discount_paisa": number
                  }
                  ComputedFields: never
                  Insert: {
                    "business_date": string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_incentive"?: boolean,"line_total_paisa": number,"product_id": string,"product_name": string,"qty": number,"sale_id": string,"shop_id": string,"staff_id": string,"unit_cost_paisa": number,"unit_price_paisa": number,"discount_paisa"?: number
                  }
                  Update: {
                    "business_date"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_incentive"?: boolean,"line_total_paisa"?: number,"product_id"?: string,"product_name"?: string,"qty"?: number,"sale_id"?: string,"shop_id"?: string,"staff_id"?: string,"unit_cost_paisa"?: number,"unit_price_paisa"?: number,"discount_paisa"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "sale_items_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sale_items_sale_id_fkey"
      columns: ["sale_id"]
isOneToOne: false
      referencedRelation: "sales"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sale_items_shop_id_fkey"
      columns: ["shop_id"]
isOneToOne: false
      referencedRelation: "shops"
      referencedColumns: ["id"]
    }
                  ]
                },"sale_payments": {
                  Row: {
                    "amount_paisa": number,"business_date": string,"cash_received_paisa": number | null,"change_paisa": number | null,"created_at": string,"created_by": string | null,"id": string,"method": Database["public"]['Enums']["sale_payment_method"],"reference": string | null,"sale_id": string,"shop_id": string,"staff_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_paisa": number,"business_date": string,"cash_received_paisa"?: number | null,"change_paisa"?: number | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"method": Database["public"]['Enums']["sale_payment_method"],"reference"?: string | null,"sale_id": string,"shop_id": string,"staff_id": string
                  }
                  Update: {
                    "amount_paisa"?: number,"business_date"?: string,"cash_received_paisa"?: number | null,"change_paisa"?: number | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"method"?: Database["public"]['Enums']["sale_payment_method"],"reference"?: string | null,"sale_id"?: string,"shop_id"?: string,"staff_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "sale_payments_sale_id_fkey"
      columns: ["sale_id"]
isOneToOne: false
      referencedRelation: "sales"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sale_payments_shop_id_fkey"
      columns: ["shop_id"]
isOneToOne: false
      referencedRelation: "shops"
      referencedColumns: ["id"]
    }
                  ]
                },"sales": {
                  Row: {
                    "approval_id": string | null,"approved_by": string | null,"bill_no": number,"business_date": string,"client_ref": string | null,"created_at": string,"created_by": string | null,"customer_id": string | null,"id": string,"items_qty": number,"note": string | null,"price_type": Database["public"]['Enums']["price_type"],"shop_id": string,"staff_id": string,"total_paisa": number,"discount_paisa": number,"promo_campaign_id": string | null,"promo_code": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "approval_id"?: string | null,"approved_by"?: string | null,"bill_no": number,"business_date": string,"client_ref"?: string | null,"created_at"?: string,"created_by"?: string | null,"customer_id"?: string | null,"id"?: string,"items_qty": number,"note"?: string | null,"price_type": Database["public"]['Enums']["price_type"],"shop_id": string,"staff_id": string,"total_paisa": number,"discount_paisa"?: number,"promo_campaign_id"?: string | null,"promo_code"?: string | null
                  }
                  Update: {
                    "approval_id"?: string | null,"approved_by"?: string | null,"bill_no"?: number,"business_date"?: string,"client_ref"?: string | null,"created_at"?: string,"created_by"?: string | null,"customer_id"?: string | null,"id"?: string,"items_qty"?: number,"note"?: string | null,"price_type"?: Database["public"]['Enums']["price_type"],"shop_id"?: string,"staff_id"?: string,"total_paisa"?: number,"discount_paisa"?: number,"promo_campaign_id"?: string | null,"promo_code"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "sales_promo_campaign_id_fkey"
      columns: ["promo_campaign_id"]
isOneToOne: false
      referencedRelation: "promo_campaigns"
      referencedColumns: ["id"]
    },
                    {
      foreignKeyName: "sales_approval_id_fkey"
      columns: ["approval_id"]
isOneToOne: false
      referencedRelation: "price_approvals"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sales_customer_id_fkey"
      columns: ["customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sales_shop_id_fkey"
      columns: ["shop_id"]
isOneToOne: false
      referencedRelation: "shops"
      referencedColumns: ["id"]
    }
                  ]
                },"shop_ledger_allocations": {
                  Row: {
                    "amount_paisa": number,"charge_entry_id": string,"created_at": string,"created_by": string | null,"credit_entry_id": string,"id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_paisa": number,"charge_entry_id": string,"created_at"?: string,"created_by"?: string | null,"credit_entry_id": string,"id"?: string
                  }
                  Update: {
                    "amount_paisa"?: number,"charge_entry_id"?: string,"created_at"?: string,"created_by"?: string | null,"credit_entry_id"?: string,"id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "shop_ledger_allocations_charge_entry_id_fkey"
      columns: ["charge_entry_id"]
isOneToOne: false
      referencedRelation: "shop_ledger_entries"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "shop_ledger_allocations_credit_entry_id_fkey"
      columns: ["credit_entry_id"]
isOneToOne: false
      referencedRelation: "shop_ledger_entries"
      referencedColumns: ["id"]
    }
                  ]
                },"shop_ledger_entries": {
                  Row: {
                    "amount_paisa": number,"created_at": string,"created_by": string | null,"due_date": string | null,"entry_at": string,"id": string,"note": string | null,"ref_id": string | null,"ref_table": string | null,"seq": number,"shop_id": string,"type": Database["public"]['Enums']["ledger_type"]
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_paisa": number,"created_at"?: string,"created_by"?: string | null,"due_date"?: string | null,"entry_at"?: string,"id"?: string,"note"?: string | null,"ref_id"?: string | null,"ref_table"?: string | null,"seq"?: never,"shop_id": string,"type": Database["public"]['Enums']["ledger_type"]
                  }
                  Update: {
                    "amount_paisa"?: number,"created_at"?: string,"created_by"?: string | null,"due_date"?: string | null,"entry_at"?: string,"id"?: string,"note"?: string | null,"ref_id"?: string | null,"ref_table"?: string | null,"seq"?: never,"shop_id"?: string,"type"?: Database["public"]['Enums']["ledger_type"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "shop_ledger_entries_shop_id_fkey"
      columns: ["shop_id"]
isOneToOne: false
      referencedRelation: "shops"
      referencedColumns: ["id"]
    }
                  ]
                },"shop_payments": {
                  Row: {
                    "amount_paisa": number,"created_at": string,"created_by": string | null,"id": string,"method": Database["public"]['Enums']["shop_payment_method"],"note": string | null,"payment_no": number,"received_at": string,"reference": string | null,"shop_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_paisa": number,"created_at"?: string,"created_by"?: string | null,"id"?: string,"method": Database["public"]['Enums']["shop_payment_method"],"note"?: string | null,"payment_no": number,"received_at"?: string,"reference"?: string | null,"shop_id": string
                  }
                  Update: {
                    "amount_paisa"?: number,"created_at"?: string,"created_by"?: string | null,"id"?: string,"method"?: Database["public"]['Enums']["shop_payment_method"],"note"?: string | null,"payment_no"?: number,"received_at"?: string,"reference"?: string | null,"shop_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "shop_payments_shop_id_fkey"
      columns: ["shop_id"]
isOneToOne: false
      referencedRelation: "shops"
      referencedColumns: ["id"]
    }
                  ]
                },"shop_return_items": {
                  Row: {
                    "condition": string,"created_at": string,"created_by": string | null,"credit_billing_mode": Database["public"]['Enums']["billing_mode"],"damaged_qty": number | null,"depot_unit_cost_paisa": number,"id": string,"product_id": string,"qty": number,"restocked_qty": number | null,"return_id": string,"shop_unit_cost_paisa": number,"unit_credit_paisa": number
                  }
                  ComputedFields: never
                  Insert: {
                    "condition": string,"created_at"?: string,"created_by"?: string | null,"credit_billing_mode": Database["public"]['Enums']["billing_mode"],"damaged_qty"?: number | null,"depot_unit_cost_paisa": number,"id"?: string,"product_id": string,"qty": number,"restocked_qty"?: number | null,"return_id": string,"shop_unit_cost_paisa": number,"unit_credit_paisa": number
                  }
                  Update: {
                    "condition"?: string,"created_at"?: string,"created_by"?: string | null,"credit_billing_mode"?: Database["public"]['Enums']["billing_mode"],"damaged_qty"?: number | null,"depot_unit_cost_paisa"?: number,"id"?: string,"product_id"?: string,"qty"?: number,"restocked_qty"?: number | null,"return_id"?: string,"shop_unit_cost_paisa"?: number,"unit_credit_paisa"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "shop_return_items_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "shop_return_items_return_id_fkey"
      columns: ["return_id"]
isOneToOne: false
      referencedRelation: "shop_returns"
      referencedColumns: ["id"]
    }
                  ]
                },"shop_returns": {
                  Row: {
                    "created_at": string,"created_by": string | null,"credit_total_paisa": number,"depot_shop_id": string,"id": string,"inspected_at": string | null,"inspected_by": string | null,"note": string | null,"return_no": number,"shop_id": string,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"credit_total_paisa"?: number,"depot_shop_id": string,"id"?: string,"inspected_at"?: string | null,"inspected_by"?: string | null,"note"?: string | null,"return_no": number,"shop_id": string,"status"?: string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"credit_total_paisa"?: number,"depot_shop_id"?: string,"id"?: string,"inspected_at"?: string | null,"inspected_by"?: string | null,"note"?: string | null,"return_no"?: number,"shop_id"?: string,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "shop_returns_depot_shop_id_fkey"
      columns: ["depot_shop_id"]
isOneToOne: false
      referencedRelation: "shops"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "shop_returns_shop_id_fkey"
      columns: ["shop_id"]
isOneToOne: false
      referencedRelation: "shops"
      referencedColumns: ["id"]
    }
                  ]
                },"shops": {
                  Row: {
                    "address": string | null,"code": string,"created_at": string,"created_by": string | null,"expires_at": string | null,"id": string,"is_active": boolean,"name": string,"paused_at": string | null,"phone": string | null,"type": Database["public"]['Enums']["shop_type"]
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string | null,"code": string,"created_at"?: string,"created_by"?: string | null,"expires_at"?: string | null,"id"?: string,"is_active"?: boolean,"name": string,"paused_at"?: string | null,"phone"?: string | null,"type": Database["public"]['Enums']["shop_type"]
                  }
                  Update: {
                    "address"?: string | null,"code"?: string,"created_at"?: string,"created_by"?: string | null,"expires_at"?: string | null,"id"?: string,"is_active"?: boolean,"name"?: string,"paused_at"?: string | null,"phone"?: string | null,"type"?: Database["public"]['Enums']["shop_type"]
                  }
                  Relationships: [
                    
                  ]
                },"staff_sessions": {
                  Row: {
                    "created_at": string,"created_by": string | null,"id": string,"last_seen_at": string,"login_at": string,"logout_at": string | null,"logout_reason": string | null,"shop_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"last_seen_at"?: string,"login_at"?: string,"logout_at"?: string | null,"logout_reason"?: string | null,"shop_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"last_seen_at"?: string,"login_at"?: string,"logout_at"?: string | null,"logout_reason"?: string | null,"shop_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "staff_sessions_shop_id_fkey"
      columns: ["shop_id"]
isOneToOne: false
      referencedRelation: "shops"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "staff_sessions_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"statement_checks": {
                  Row: {
                    "app_total_paisa": number,"business_date": string,"created_at": string,"created_by": string | null,"id": string,"method": Database["public"]['Enums']["collect_method"],"shop_id": string,"statement_total_paisa": number
                  }
                  ComputedFields: never
                  Insert: {
                    "app_total_paisa": number,"business_date": string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"method": Database["public"]['Enums']["collect_method"],"shop_id": string,"statement_total_paisa": number
                  }
                  Update: {
                    "app_total_paisa"?: number,"business_date"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"method"?: Database["public"]['Enums']["collect_method"],"shop_id"?: string,"statement_total_paisa"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "statement_checks_shop_id_fkey"
      columns: ["shop_id"]
isOneToOne: false
      referencedRelation: "shops"
      referencedColumns: ["id"]
    }
                  ]
                },"stock_count_items": {
                  Row: {
                    "count_id": string,"counted_qty": number,"created_at": string,"created_by": string | null,"expected_qty": number | null,"id": string,"product_id": string,"unit_cost_paisa": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "count_id": string,"counted_qty"?: number,"created_at"?: string,"created_by"?: string | null,"expected_qty"?: number | null,"id"?: string,"product_id": string,"unit_cost_paisa"?: number | null
                  }
                  Update: {
                    "count_id"?: string,"counted_qty"?: number,"created_at"?: string,"created_by"?: string | null,"expected_qty"?: number | null,"id"?: string,"product_id"?: string,"unit_cost_paisa"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "stock_count_items_count_id_fkey"
      columns: ["count_id"]
isOneToOne: false
      referencedRelation: "stock_counts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "stock_count_items_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    }
                  ]
                },"stock_counts": {
                  Row: {
                    "count_no": number,"created_at": string,"created_by": string | null,"decided_at": string | null,"decided_by": string | null,"id": string,"note": string | null,"period_from": string,"shop_id": string,"started_by": string,"status": string,"submitted_at": string | null,"submitted_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "count_no": number,"created_at"?: string,"created_by"?: string | null,"decided_at"?: string | null,"decided_by"?: string | null,"id"?: string,"note"?: string | null,"period_from": string,"shop_id": string,"started_by": string,"status"?: string,"submitted_at"?: string | null,"submitted_by"?: string | null
                  }
                  Update: {
                    "count_no"?: number,"created_at"?: string,"created_by"?: string | null,"decided_at"?: string | null,"decided_by"?: string | null,"id"?: string,"note"?: string | null,"period_from"?: string,"shop_id"?: string,"started_by"?: string,"status"?: string,"submitted_at"?: string | null,"submitted_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "stock_counts_shop_id_fkey"
      columns: ["shop_id"]
isOneToOne: false
      referencedRelation: "shops"
      referencedColumns: ["id"]
    }
                  ]
                },"stock_movements": {
                  Row: {
                    "bucket": Database["public"]['Enums']["stock_bucket"],"created_at": string,"created_by": string | null,"id": string,"note": string | null,"product_id": string,"qty": number,"ref_id": string | null,"ref_table": string | null,"shop_id": string,"type": Database["public"]['Enums']["movement_type"],"unit_cost_paisa": number
                  }
                  ComputedFields: never
                  Insert: {
                    "bucket": Database["public"]['Enums']["stock_bucket"],"created_at"?: string,"created_by"?: string | null,"id"?: string,"note"?: string | null,"product_id": string,"qty": number,"ref_id"?: string | null,"ref_table"?: string | null,"shop_id": string,"type": Database["public"]['Enums']["movement_type"],"unit_cost_paisa": number
                  }
                  Update: {
                    "bucket"?: Database["public"]['Enums']["stock_bucket"],"created_at"?: string,"created_by"?: string | null,"id"?: string,"note"?: string | null,"product_id"?: string,"qty"?: number,"ref_id"?: string | null,"ref_table"?: string | null,"shop_id"?: string,"type"?: Database["public"]['Enums']["movement_type"],"unit_cost_paisa"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "stock_movements_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "stock_movements_shop_id_fkey"
      columns: ["shop_id"]
isOneToOne: false
      referencedRelation: "shops"
      referencedColumns: ["id"]
    }
                  ]
                },"subscription_pauses": {
                  Row: {
                    "created_at": string,"created_by": string | null,"days_credited": number | null,"id": string,"new_expires_at": string | null,"paused_at": string,"paused_by": string,"previous_expires_at": string | null,"reason": string | null,"resumed_at": string | null,"resumed_by": string | null,"shop_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"days_credited"?: number | null,"id"?: string,"new_expires_at"?: string | null,"paused_at": string,"paused_by": string,"previous_expires_at"?: string | null,"reason"?: string | null,"resumed_at"?: string | null,"resumed_by"?: string | null,"shop_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"days_credited"?: number | null,"id"?: string,"new_expires_at"?: string | null,"paused_at"?: string,"paused_by"?: string,"previous_expires_at"?: string | null,"reason"?: string | null,"resumed_at"?: string | null,"resumed_by"?: string | null,"shop_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "subscription_pauses_shop_id_fkey"
      columns: ["shop_id"]
isOneToOne: false
      referencedRelation: "shops"
      referencedColumns: ["id"]
    }
                  ]
                },"subscription_renewals": {
                  Row: {
                    "amount_paisa": number,"created_at": string,"created_by": string | null,"id": string,"new_expires_at": string,"note": string | null,"period_from": string,"period_to": string,"plan": string,"previous_expires_at": string | null,"renewed_by": string,"shop_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_paisa": number,"created_at"?: string,"created_by"?: string | null,"id"?: string,"new_expires_at": string,"note"?: string | null,"period_from": string,"period_to": string,"plan": string,"previous_expires_at"?: string | null,"renewed_by": string,"shop_id": string
                  }
                  Update: {
                    "amount_paisa"?: number,"created_at"?: string,"created_by"?: string | null,"id"?: string,"new_expires_at"?: string,"note"?: string | null,"period_from"?: string,"period_to"?: string,"plan"?: string,"previous_expires_at"?: string | null,"renewed_by"?: string,"shop_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "subscription_renewals_shop_id_fkey"
      columns: ["shop_id"]
isOneToOne: false
      referencedRelation: "shops"
      referencedColumns: ["id"]
    }
                  ]
                },"supplier_ledger_entries": {
                  Row: {
                    "amount_paisa": number,"created_at": string,"created_by": string | null,"due_date": string | null,"entry_at": string,"id": string,"note": string | null,"ref_id": string | null,"ref_table": string | null,"seq": number,"shop_id": string,"supplier_id": string,"type": Database["public"]['Enums']["supplier_ledger_type"]
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_paisa": number,"created_at"?: string,"created_by"?: string | null,"due_date"?: string | null,"entry_at"?: string,"id"?: string,"note"?: string | null,"ref_id"?: string | null,"ref_table"?: string | null,"seq"?: never,"shop_id": string,"supplier_id": string,"type": Database["public"]['Enums']["supplier_ledger_type"]
                  }
                  Update: {
                    "amount_paisa"?: number,"created_at"?: string,"created_by"?: string | null,"due_date"?: string | null,"entry_at"?: string,"id"?: string,"note"?: string | null,"ref_id"?: string | null,"ref_table"?: string | null,"seq"?: never,"shop_id"?: string,"supplier_id"?: string,"type"?: Database["public"]['Enums']["supplier_ledger_type"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "supplier_ledger_entries_shop_id_fkey"
      columns: ["shop_id"]
isOneToOne: false
      referencedRelation: "shops"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "supplier_ledger_entries_supplier_id_fkey"
      columns: ["supplier_id"]
isOneToOne: false
      referencedRelation: "suppliers"
      referencedColumns: ["id"]
    }
                  ]
                },"supplier_payments": {
                  Row: {
                    "amount_paisa": number,"created_at": string,"created_by": string | null,"id": string,"method": Database["public"]['Enums']["shop_payment_method"],"note": string | null,"paid_at": string,"payment_no": number,"reference": string | null,"shop_id": string,"supplier_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_paisa": number,"created_at"?: string,"created_by"?: string | null,"id"?: string,"method": Database["public"]['Enums']["shop_payment_method"],"note"?: string | null,"paid_at"?: string,"payment_no": number,"reference"?: string | null,"shop_id": string,"supplier_id": string
                  }
                  Update: {
                    "amount_paisa"?: number,"created_at"?: string,"created_by"?: string | null,"id"?: string,"method"?: Database["public"]['Enums']["shop_payment_method"],"note"?: string | null,"paid_at"?: string,"payment_no"?: number,"reference"?: string | null,"shop_id"?: string,"supplier_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "supplier_payments_shop_id_fkey"
      columns: ["shop_id"]
isOneToOne: false
      referencedRelation: "shops"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "supplier_payments_supplier_id_fkey"
      columns: ["supplier_id"]
isOneToOne: false
      referencedRelation: "suppliers"
      referencedColumns: ["id"]
    }
                  ]
                },"suppliers": {
                  Row: {
                    "address": string | null,"created_at": string,"created_by": string | null,"id": string,"is_active": boolean,"name": string,"note": string | null,"payment_terms_days": number | null,"phone": string | null,"shop_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_active"?: boolean,"name": string,"note"?: string | null,"payment_terms_days"?: number | null,"phone"?: string | null,"shop_id": string
                  }
                  Update: {
                    "address"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_active"?: boolean,"name"?: string,"note"?: string | null,"payment_terms_days"?: number | null,"phone"?: string | null,"shop_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "suppliers_shop_id_fkey"
      columns: ["shop_id"]
isOneToOne: false
      referencedRelation: "shops"
      referencedColumns: ["id"]
    }
                  ]
                },"units": {
                  Row: {
                    "created_at": string,"created_by": string | null,"id": string,"is_active": boolean,"name": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"is_active"?: boolean,"name": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"is_active"?: boolean,"name"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"vouchers": {
                  Row: {
                    "amount_paisa": number,"code": string,"created_at": string,"created_by": string | null,"expires_on": string | null,"id": string,"note": string | null,"redeemed_at": string | null,"redeemed_by": string | null,"redeemed_sale_id": string | null,"shop_id": string,"status": string,"voided_at": string | null,"voided_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_paisa": number,"code": string,"created_at"?: string,"created_by"?: string | null,"expires_on"?: string | null,"id"?: string,"note"?: string | null,"redeemed_at"?: string | null,"redeemed_by"?: string | null,"redeemed_sale_id"?: string | null,"shop_id": string,"status"?: string,"voided_at"?: string | null,"voided_by"?: string | null
                  }
                  Update: {
                    "amount_paisa"?: number,"code"?: string,"created_at"?: string,"created_by"?: string | null,"expires_on"?: string | null,"id"?: string,"note"?: string | null,"redeemed_at"?: string | null,"redeemed_by"?: string | null,"redeemed_sale_id"?: string | null,"shop_id"?: string,"status"?: string,"voided_at"?: string | null,"voided_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "vouchers_redeemed_sale_id_fkey"
      columns: ["redeemed_sale_id"]
isOneToOne: false
      referencedRelation: "sales"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "vouchers_shop_id_fkey"
      columns: ["shop_id"]
isOneToOne: false
      referencedRelation: "shops"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            "stock_balances": {
                  Row: {
                    "damaged_qty": number | null,"product_id": string,"returned_qty": number | null,"saleable_qty": number | null,"saleable_value_paisa": number | null,"shop_id": string
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "stock_movements_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "stock_movements_shop_id_fkey"
      columns: ["shop_id"]
isOneToOne: false
      referencedRelation: "shops"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Functions: {
            "allocate_shop_payment":
{ Args: { "p_items"?: Json,"p_payment_id": string }; Returns: Json
                           },
"approve_wholesale":
{ Args: { "p_pin"?: string,"p_shop_id": string }; Returns: Json
                           },
"assert_can_manage_user":
{ Args: { "p_role": Database["public"]['Enums']["user_role"],"p_shop_id": string }; Returns: undefined
                           },
"cash_close_report":
{ Args: { "p_date": string,"p_shop_id": string }; Returns: {
              "closed": boolean,"counted_cash_paisa": number,"difference_paisa": number,"expected_cash_paisa": number,"staff_id": string,"staff_name": string,"submitted_at": string
            }[]
                           },
"check_request_session":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"check_promo":
{ Args: { "p_code": string,"p_customer_id": string,"p_items": Json,"p_price_type": Database["public"]['Enums']["price_type"],"p_shop_id": string }; Returns: Json
                           },
"promo_usage":
{ Args: Record<PropertyKey, never>; Returns: {
              "campaign_id": string,"discount_paisa": number,"uses": number
            }[]
                           },
"save_promo_campaign":
{ Args: { "p_all_shops": boolean,"p_amount_paisa": number,"p_category_ids": string[],"p_code": string,"p_ends_on": string,"p_id": string,"p_is_active": boolean,"p_kind": string,"p_max_discount_paisa": number,"p_max_uses": number,"p_min_bill_paisa": number,"p_name": string,"p_once_per_customer": boolean,"p_owner_shop_id": string,"p_percent": number,"p_shop_ids": string[],"p_starts_on": string }; Returns: string
                           },
"set_promo_active":
{ Args: { "p_active": boolean,"p_id": string }; Returns: undefined
                           },
"check_voucher":
{ Args: { "p_code": string,"p_shop_id": string }; Returns: Json
                           },
"checkout":
{ Args: { "p_promo_code"?: string,"p_account_payment"?: Json,"p_approval_id": string,"p_client_ref"?: string,"p_customer_id": string,"p_items": Json,"p_note"?: string,"p_payments": Json,"p_price_type": Database["public"]['Enums']["price_type"],"p_shop_id": string }; Returns: Json
                           },
"confirm_invoice_receipt":
{ Args: { "p_invoice_id": string,"p_items"?: Json }; Returns: Json
                           },
"create_company_return":
{ Args: { "p_items": Json,"p_note"?: string,"p_supplier_name": string }; Returns: Json
                           },
"create_depot_invoice":
{ Args: { "p_items": Json,"p_note"?: string,"p_shop_id": string }; Returns: Json
                           },
"create_purchase":
{ Args: { "p_items": Json,"p_note"?: string,"p_shop_id": string,"p_supplier_invoice_no": string,"p_supplier_name": string }; Returns: Json
                           },
"create_sale":
{ Args: { "p_promo_code"?: string,"p_approval_id": string,"p_client_ref"?: string,"p_customer_id": string,"p_items": Json,"p_note"?: string,"p_payments": Json,"p_price_type": Database["public"]['Enums']["price_type"],"p_shop_id": string }; Returns: Json
                           },
"create_shop":
{ Args: { "p_address"?: string,"p_code": string,"p_expires_at"?: string,"p_name": string,"p_phone"?: string,"p_type": Database["public"]['Enums']["shop_type"] }; Returns: string
                           },
"create_shop_return":
{ Args: { "p_items": Json,"p_note"?: string,"p_shop_id": string }; Returns: Json
                           },
"customer_dues":
{ Args: { "p_shop_id": string }; Returns: {
              "customer_id": string,"due_paisa": number
            }[]
                           },
"dashboard_sales":
{ Args: { "p_from": string,"p_group"?: string,"p_shop_id": string,"p_to": string }; Returns: Json
                           },
"decide_customer_return":
{ Args: { "p_approve": boolean,"p_note"?: string,"p_return_id": string }; Returns: undefined
                           },
"decide_stock_count":
{ Args: { "p_approve": boolean,"p_count_id": string,"p_note"?: string }; Returns: undefined
                           },
"demo_load":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"demo_remove":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"demo_reset":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"demo_status":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"depot_overview":
{ Args: { "p_from": string,"p_to": string }; Returns: Json
                           },
"end_session":
{ Args: { "p_session_id": string }; Returns: undefined
                           },
"expiring_shops":
{ Args: Record<PropertyKey, never>; Returns: {
              "expires_at": string,"name": string,"shop_id": string,"status": string
            }[]
                           },
"get_my_context":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"go_live":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"heartbeat":
{ Args: { "p_session_id": string }; Returns: undefined
                           },
"import_opening_stock":
{ Args: { "p_dry_run"?: boolean,"p_rows": Json,"p_shop_id": string }; Returns: Json
                           },
"import_products":
{ Args: { "p_dry_run"?: boolean,"p_owner_shop_id": string,"p_rows": Json }; Returns: Json
                           },
"inspect_return":
{ Args: { "p_items"?: Json,"p_return_id": string }; Returns: undefined
                           },
"issue_voucher":
{ Args: { "p_amount_paisa": number,"p_expires_on"?: string,"p_note"?: string,"p_shop_id": string }; Returns: Json
                           },
"low_stock":
{ Args: { "p_shop_id": string }; Returns: {
              "barcode": string,"name": string,"product_id": string,"reorder_level": number,"saleable_qty": number
            }[]
                           },
"mark_damaged":
{ Args: { "p_note"?: string,"p_product_id": string,"p_qty": number,"p_shop_id": string }; Returns: string
                           },
"money_book":
{ Args: { "p_from": string,"p_shop_id": string,"p_to": string }; Returns: {
              "amount_paisa": number,"business_date": string,"direction": string,"happened_at": string,"journal": string,"kind": string,"party": string,"ref": string
            }[]
                           },
"money_position":
{ Args: { "p_shop_id": string }; Returns: {
              "balance": number,"journal": string,"money_in": number,"money_out": number
            }[]
                           },
"my_cash_closes":
{ Args: { "p_limit"?: number }; Returns: {
              "business_date": string,"counted_cash_paisa": number,"id": string,"submitted_at": string
            }[]
                           },
"pause_subscription":
{ Args: { "p_reason"?: string,"p_shop_id": string }; Returns: Json
                           },
"record_customer_payment":
{ Args: { "p_allow_credit"?: boolean,"p_amount_paisa": number,"p_customer_id": string,"p_method": Database["public"]['Enums']["collect_method"],"p_reference"?: string }; Returns: Json
                           },
"record_ledger_adjustment":
{ Args: { "p_amount_paisa": number,"p_note": string,"p_shop_id": string }; Returns: undefined
                           },
"record_opening_balance":
{ Args: { "p_amount_paisa": number,"p_as_of": string,"p_note"?: string,"p_shop_id": string }; Returns: Json
                           },
"record_shop_payment":
{ Args: { "p_amount_paisa": number,"p_method": Database["public"]['Enums']["shop_payment_method"],"p_note"?: string,"p_received_at"?: string,"p_reference"?: string,"p_shop_id": string }; Returns: Json
                           },
"record_supplier_adjustment":
{ Args: { "p_amount_paisa": number,"p_as_of"?: string,"p_note": string,"p_supplier_id": string }; Returns: undefined
                           },
"record_supplier_payment":
{ Args: { "p_amount_paisa": number,"p_method": Database["public"]['Enums']["shop_payment_method"],"p_note"?: string,"p_paid_at"?: string,"p_reference"?: string,"p_supplier_id": string }; Returns: Json
                           },
"renew_subscription":
{ Args: { "p_amount_paisa": number,"p_note"?: string,"p_plan": string,"p_shop_id": string }; Returns: Json
                           },
"report_category_sales":
{ Args: { "p_from": string,"p_shop_id": string,"p_to": string }; Returns: {
              "category_id": string,"category_name": string,"products": number,"sales_paisa": number,"sold_qty": number
            }[]
                           },
"report_expenses":
{ Args: { "p_from": string,"p_shop_id": string,"p_to": string }; Returns: {
              "amount_paisa": number,"category": string,"count": number
            }[]
                           },
"report_incentives":
{ Args: { "p_from": string,"p_shop_id": string,"p_to": string }; Returns: {
              "cost_paisa": number,"product_id": string,"product_name": string,"qty": number
            }[]
                           },
"report_payments":
{ Args: { "p_from": string,"p_shop_id": string,"p_to": string }; Returns: {
              "amount_paisa": number,"count": number,"method": Database["public"]['Enums']["sale_payment_method"]
            }[]
                           },
"report_product_movement":
{ Args: { "p_from": string,"p_shop_id": string,"p_to": string }; Returns: {
              "product_id": string,"product_name": string,"sales_paisa": number,"shops": number,"sold_qty": number,"stock_qty": number
            }[]
                           },
"report_purchases":
{ Args: { "p_from": string,"p_group"?: string,"p_shop_id": string,"p_to": string }; Returns: {
              "amount_paisa": number,"docs": number,"period": string,"qty": number,"source": string
            }[]
                           },
"report_sales":
{ Args: { "p_from": string,"p_group"?: string,"p_shop_id": string,"p_to": string }; Returns: {
              "bills": number,"cogs_paisa": number,"gross_profit_paisa": number,"incentive_cost_paisa": number,"incentive_qty": number,"items_qty": number,"period": string,"sales_paisa": number,"shop_id": string
            }[]
                           },
"report_shop_ranking":
{ Args: { "p_from": string,"p_to": string }; Returns: {
              "bills": number,"due_paisa": number,"purchases_paisa": number,"sales_paisa": number,"shop_id": string,"shop_name": string,"shop_type": Database["public"]['Enums']["shop_type"]
            }[]
                           },
"report_staff_hours":
{ Args: { "p_from": string,"p_shop_id": string,"p_to": string }; Returns: {
              "business_date": string,"display_name": string,"first_login": string,"last_logout": string,"minutes": number,"open_session": boolean,"sessions": number,"user_id": string
            }[]
                           },
"report_staff_sales":
{ Args: { "p_from": string,"p_shop_id": string,"p_to": string }; Returns: {
              "amount_paisa": number,"bills": number,"business_date": string,"method": Database["public"]['Enums']["sale_payment_method"],"staff_id": string,"staff_name": string
            }[]
                           },
"report_top_customers":
{ Args: { "p_from": string,"p_limit"?: number,"p_shop_id": string,"p_to": string }; Returns: {
              "bills": number,"customer_id": string,"due_paisa": number,"name": string,"phone": string,"sales_paisa": number
            }[]
                           },
"request_customer_return":
{ Args: { "p_items": Json,"p_note"?: string,"p_refund_method": string,"p_sale_id": string }; Returns: Json
                           },
"resolve_shortage":
{ Args: { "p_note"?: string,"p_resolution": string,"p_shortage_id": string }; Returns: undefined
                           },
"resume_subscription":
{ Args: { "p_shop_id": string }; Returns: Json
                           },
"save_category":
{ Args: { "p_id": string,"p_is_active"?: boolean,"p_name": string }; Returns: string
                           },
"save_company":
{ Args: { "p_id": string,"p_is_active"?: boolean,"p_name": string }; Returns: string
                           },
"save_expense":
{ Args: { "p_amount_paisa": number,"p_category": string,"p_id": string,"p_note"?: string,"p_shop_id": string,"p_spent_on": string }; Returns: string
                           },
"save_statement_check":
{ Args: { "p_date": string,"p_method": Database["public"]['Enums']["collect_method"],"p_shop_id": string,"p_statement_total_paisa": number }; Returns: Json
                           },
"save_supplier":
{ Args: { "p_address"?: string,"p_is_active"?: boolean,"p_name": string,"p_note"?: string,"p_payment_terms_days"?: number,"p_phone"?: string,"p_shop_id": string,"p_supplier_id"?: string }; Returns: Json
                           },
"save_unit":
{ Args: { "p_id": string,"p_is_active"?: boolean,"p_name": string }; Returns: string
                           },
"set_approval_pin":
{ Args: { "p_pin": string }; Returns: undefined
                           },
"set_business_rule":
{ Args: { "p_key": string,"p_shop_id": string,"p_value": Json }; Returns: undefined
                           },
"set_count_item":
{ Args: { "p_add"?: boolean,"p_count_id": string,"p_product_id": string,"p_qty": number }; Returns: number
                           },
"set_shop_expiry":
{ Args: { "p_expires_on": string,"p_shop_id": string }; Returns: undefined
                           },
"set_user_active":
{ Args: { "p_active": boolean,"p_user_id": string }; Returns: undefined
                           },
"shop_dues":
{ Args: Record<PropertyKey, never>; Returns: {
              "due_paisa": number,"last_payment_at": string,"shop_id": string,"shop_name": string,"shop_type": Database["public"]['Enums']["shop_type"]
            }[]
                           },
"shop_dues_ageing":
{ Args: { "p_shop_id"?: string }; Returns: {
              "d1_30_paisa": number,"d31_60_paisa": number,"d61_90_paisa": number,"not_due_paisa": number,"oldest_days": number,"outstanding_paisa": number,"over_90_paisa": number,"shop_id": string,"shop_name": string,"shop_phone": string
            }[]
                           },
"shop_ledger":
{ Args: { "p_from"?: string,"p_shop_id": string,"p_to"?: string }; Returns: {
              "amount_paisa": number,"balance_paisa": number,"entry_at": string,"id": string,"is_opening": boolean,"note": string,"ref_id": string,"ref_table": string,"seq": number,"type": Database["public"]['Enums']["ledger_type"]
            }[]
                           },
"shop_open_charges":
{ Args: { "p_shop_id": string }; Returns: {
              "amount_paisa": number,"days_overdue": number,"due_date": string,"entry_at": string,"id": string,"note": string,"outstanding_paisa": number,"ref_id": string,"ref_table": string,"type": Database["public"]['Enums']["ledger_type"]
            }[]
                           },
"shop_pauses":
{ Args: { "p_shop_id": string }; Returns: {
              "days_credited": number,"id": string,"new_expires_at": string,"paused_at": string,"previous_expires_at": string,"reason": string,"resumed_at": string
            }[]
                           },
"shop_pnl":
{ Args: { "p_from": string,"p_shop_id": string,"p_to": string }; Returns: Json
                           },
"start_session":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"start_stock_count":
{ Args: { "p_note"?: string,"p_shop_id": string }; Returns: string
                           },
"statement_report":
{ Args: { "p_date": string,"p_shop_id": string }; Returns: {
              "app_total_paisa": number,"difference_paisa": number,"method": Database["public"]['Enums']["collect_method"],"statement_total_paisa": number
            }[]
                           },
"stock_by_company":
{ Args: { "p_shop_id": string }; Returns: {
              "company_id": string,"company_name": string,"products": number,"saleable_qty": number,"value_paisa": number
            }[]
                           },
"stock_count_report":
{ Args: { "p_count_id": string }; Returns: {
              "counted_qty": number,"expected_qty": number,"missing_qty": number,"missing_value_paisa": number,"other_qty": number,"product_id": string,"product_name": string,"received_qty": number,"returned_qty": number,"sold_qty": number,"unit_cost_paisa": number
            }[]
                           },
"stock_count_staff":
{ Args: { "p_count_id": string }; Returns: {
              "display_name": string,"hours": number,"sessions": number,"user_id": string
            }[]
                           },
"submit_cash_close":
{ Args: { "p_counted_cash_paisa": number,"p_note"?: string,"p_shop_id": string }; Returns: Json
                           },
"submit_stock_count":
{ Args: { "p_count_id": string }; Returns: undefined
                           },
"supplier_bills_due":
{ Args: { "p_days"?: number,"p_shop_id": string }; Returns: {
              "days_overdue": number,"due_date": string,"outstanding_paisa": number,"purchase_id": string,"purchase_no": number,"supplier_id": string,"supplier_invoice_no": string,"supplier_name": string,"total_paisa": number
            }[]
                           },
"supplier_dues_ageing":
{ Args: { "p_shop_id": string }; Returns: {
              "d1_30_paisa": number,"d31_60_paisa": number,"d61_90_paisa": number,"not_due_paisa": number,"oldest_days": number,"outstanding_paisa": number,"over_90_paisa": number,"supplier_id": string,"supplier_name": string,"supplier_phone": string
            }[]
                           },
"supplier_ledger_view":
{ Args: { "p_from"?: string,"p_supplier_id": string,"p_to"?: string }; Returns: {
              "amount_paisa": number,"balance_paisa": number,"due_date": string,"entry_at": string,"id": string,"note": string,"ref_id": string,"ref_table": string,"type": string
            }[]
                           },
"suppliers_list":
{ Args: { "p_shop_id": string }; Returns: {
              "address": string,"bills": number,"due_paisa": number,"id": string,"is_active": boolean,"last_purchase_at": string,"name": string,"note": string,"payment_terms_days": number,"phone": string
            }[]
                           },
"svc_create_profile":
{ Args: { "p_actor": string,"p_display_name": string,"p_role": Database["public"]['Enums']["user_role"],"p_shop_id": string,"p_user_id": string,"p_username": string }; Returns: undefined
                           },
"svc_login_locked":
{ Args: { "p_login": string }; Returns: boolean
                           },
"svc_record_login":
{ Args: { "p_login": string,"p_succeeded": boolean }; Returns: undefined
                           },
"svc_set_approval_pin":
{ Args: { "p_pin": string,"p_user_id": string }; Returns: undefined
                           },
"svc_set_demo_mode":
{ Args: { "p_on": boolean }; Returns: undefined
                           },
"svc_shop_scoped_tables":
{ Args: Record<PropertyKey, never>; Returns: {
              "column_name": string,"table_name": string
            }[]
                           },
"svc_tables_without_rls":
{ Args: Record<PropertyKey, never>; Returns: {
              "table_name": string
            }[]
                           },
"update_shop":
{ Args: { "p_address": string,"p_is_active": boolean,"p_name": string,"p_phone": string,"p_shop_id": string }; Returns: undefined
                           },
"upsert_customer":
{ Args: { "p_address"?: string,"p_due_limit_paisa"?: number,"p_id": string,"p_is_active"?: boolean,"p_name": string,"p_phone": string,"p_shop_id": string }; Returns: string
                           },
"upsert_product":
{ Args: { "p_barcode": string,"p_category_id"?: string,"p_company_id"?: string,"p_id": string,"p_is_active"?: boolean,"p_name": string,"p_owner_shop_id": string,"p_purchase_price_paisa": number,"p_reorder_level"?: number,"p_retail_price_paisa": number,"p_unit": string,"p_wholesale_price_paisa": number }; Returns: string
                           },
"void_expense":
{ Args: { "p_id": string }; Returns: undefined
                           },
"void_purchase":
{ Args: { "p_purchase_id": string,"p_reason": string }; Returns: undefined
                           },
"void_voucher":
{ Args: { "p_id": string }; Returns: undefined
                           }
          }
          Enums: {
            "billing_mode": "on_arrival"|"after_sale","collect_method": "cash"|"bkash"|"nagad"|"rocket"|"card_bank","invoice_status": "sent"|"received"|"received_with_shortage","ledger_type": "invoice"|"return"|"payment"|"adjustment","movement_type": "opening_stock"|"company_purchase"|"own_purchase"|"invoice_out"|"invoice_receive"|"shortage_resolve"|"shop_return_out"|"shop_return_in"|"return_inspect"|"mark_damaged"|"company_return"|"sale"|"incentive"|"customer_return"|"count_adjustment"|"purchase_void","price_type": "retail"|"wholesale","sale_payment_method": "cash"|"bkash"|"nagad"|"rocket"|"card_bank"|"due"|"credit"|"voucher","shop_payment_method": "cash"|"bkash"|"nagad"|"rocket"|"bank","shop_type": "depot"|"own_business"|"partnership","stock_bucket": "saleable"|"returned"|"damaged","supplier_ledger_type": "purchase"|"payment"|"adjustment"|"void"|"return","user_role": "depot_admin"|"shop_admin"|"staff"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "billing_mode": ["on_arrival", "after_sale"],"collect_method": ["cash", "bkash", "nagad", "rocket", "card_bank"],"invoice_status": ["sent", "received", "received_with_shortage"],"ledger_type": ["invoice", "return", "payment", "adjustment"],"movement_type": ["opening_stock", "company_purchase", "own_purchase", "invoice_out", "invoice_receive", "shortage_resolve", "shop_return_out", "shop_return_in", "return_inspect", "mark_damaged", "company_return", "sale", "incentive", "customer_return", "count_adjustment", "purchase_void"],"price_type": ["retail", "wholesale"],"sale_payment_method": ["cash", "bkash", "nagad", "rocket", "card_bank", "due", "credit", "voucher"],"shop_payment_method": ["cash", "bkash", "nagad", "rocket", "bank"],"shop_type": ["depot", "own_business", "partnership"],"stock_bucket": ["saleable", "returned", "damaged"],"supplier_ledger_type": ["purchase", "payment", "adjustment", "void", "return"],"user_role": ["depot_admin", "shop_admin", "staff"]
          }
        }
} as const
