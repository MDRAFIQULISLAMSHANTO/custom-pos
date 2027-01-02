-- A sent invoice can be cancelled. On its own, so both values are committed before any function uses them.
alter type public.invoice_status add value if not exists 'cancelled';
alter type public.movement_type add value if not exists 'invoice_cancel';
