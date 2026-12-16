import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { mdiBasketOutline, mdiCheck, mdiChevronRight, mdiClose, mdiHistory } from "@mdi/js";
import Icon from "../components/Icon";
import { ItemThumb } from "../components/ItemImage";
import Page from "../components/Page";
import { InlineError, ScreenState } from "../components/ui";
import { api } from "../lib/api";
import { inBackground } from "../lib/optimistic";
import { colors } from "../theme";
import useScreenData from "../lib/useScreenData";
import { formatPriceInput, money, parsePrice, priceInput, tripDate, validPrice, type HistoryDetail, type HistoryList } from "../lib/grocery";
import type FlattenedShoppingListItem from "@shared/types/FlattenedShoppingListItem";

export function ListHistory() {
  const locationId = Number(useParams().locationId);
  const { data, loading, error, reload } = useScreenData<HistoryList[]>("/listHistory/" + locationId);
  const lists = data ?? [];
  return <Page title="Past Lists" back={`/locations/${locationId}/list`}>
    <InlineError message={data ? error : null} />
    {!lists.length && <ScreenState loading={loading} title={error ? "Couldn't load your lists" : "No past lists"}
      description={error ?? undefined} action={error ? "Try again" : undefined} onAction={reload} />}
    {lists.map(list => <Link key={list.shopping_list_id} className="card history-row" to={`/history/${list.shopping_list_id}`} aria-label={"View " + tripDate(list.completed_at)}>
      <span className="history-icon"><Icon path={list.completed_at ? mdiHistory : mdiBasketOutline} size={25} color={colors.primary} /></span>
      <span className="grow">
        <span className="list-name">{tripDate(list.completed_at)}</span>
        <span className="list-meta">{list._count.item_in_list} {list._count.item_in_list === 1 ? "item" : "items"} / {list.completed_at ? "Completed" : "In progress"}</span>
      </span>
      <Icon path={mdiChevronRight} color={colors.muted} />
    </Link>)}
  </Page>;
}

export function PastList() {
  const listId = Number(useParams().listId);
  const { data, loading, error, reload } = useScreenData<HistoryDetail>("/listHistory/detail/" + listId);
  const [params, setParams] = useSearchParams();
  const [editing, setEditing] = useState<number | null>(null);
  // Saved prices show at once; the next read from the server replaces them.
  const [saved, setSaved] = useState<{ entries: Record<number, number | null>; items: Record<number, number> }>({ entries: {}, items: {} });
  const back = data?.list.location_id ? `/locations/${data.list.location_id}/history` : "/";
  if (!data) return <Page title="Trip Details" back={back}><ScreenState loading={loading} title="Couldn't load this trip" description={error ?? undefined} action={loading ? undefined : "Try again"} onAction={reload} /></Page>;
  const rows = data.items.map(item => ({
    ...item,
    discount_price: item.item_in_list_id in saved.entries ? saved.entries[item.item_in_list_id] : item.discount_price,
    regular_price: item.item_id != null && item.item_id in saved.items ? saved.items[item.item_id] : item.regular_price,
  }));
  function savePrices(item: FlattenedShoppingListItem, regular: number | null, sale: number | null) {
    const before = saved;
    setSaved(current => ({ entries: { ...current.entries, [item.item_in_list_id]: sale }, items: regular == null || item.item_id == null ? current.items : { ...current.items, [item.item_id]: regular } }));
    setEditing(null);
    inBackground(() => api.patch(`/listHistory/entries/${item.item_in_list_id}/price`, { regular_price: regular, discount_price: sale }).then(reload), () => setSaved(before));
  }
  const buyers = new Map<string, { name: string; total: number; unknown: number }>();
  let total = 0, unknown = 0;
  for (const item of rows) {
    const key = item.buyer_id == null ? "none" : String(item.buyer_id);
    const group = buyers.get(key) ?? { name: item.buyer_name ?? "Unassigned", total: 0, unknown: 0 };
    const price = item.discount_price ?? item.regular_price;
    if (price == null) { unknown++; group.unknown++; }
    else { const subtotal = price * (item.quantity ?? 0); total += subtotal; group.total += subtotal; }
    buyers.set(key, group);
  }
  const buyerKey = (item: HistoryDetail["items"][number]) => item.buyer_id == null ? "none" : String(item.buyer_id);
  const filter = params.get("buyer") ?? "all";
  const activeFilter = buyers.has(filter) ? filter : "all";
  const items = activeFilter === "all" ? rows : rows.filter(item => buyerKey(item) === activeFilter);
  const setFilter = (value: string) => setParams(prev => { const next = new URLSearchParams(prev); if (value === "all") next.delete("buyer"); else next.set("buyer", value); return next; }, { replace: true });
  return <Page title={tripDate(data.list.completed_at)} back={back} headerClassName="trip-page-header"><div className="trip-detail">
    <InlineError message={error} />
    <h2 className="section-title spaced">Totals</h2>
    <div className="summary totals">
      <button type="button" className="totals-row totals-main" aria-pressed={buyers.size > 1 && activeFilter === "all"} onClick={() => setFilter("all")}>
        <span className="grow"><span className="money-name">{unknown ? "Known total" : "Total"}</span>
          <span className="list-meta">{data.items.length} {data.items.length === 1 ? "item" : "items"}{unknown ? " / " + unknown + " without a price" : ""}</span></span>
        <span className="total">{money(total)}</span>
      </button>
      {buyers.size > 1 && [...buyers.entries()].map(([key, group]) => <button key={key} type="button" className="totals-row" aria-pressed={key === activeFilter}
        onClick={() => setFilter(key === activeFilter ? "all" : key)}>
        <span className="grow"><span className="money-name">{group.name}</span>{!!group.unknown && <span className="list-meta">{group.unknown} without a price</span>}</span>
        <span className="amount">{money(group.total)}</span>
      </button>)}
    </div>
    <h2 className="section-title spaced">What was on the list</h2>
    {buyers.size > 1 && <div className="chip-row" role="group" aria-label="Filter by buyer">
      {[["all", "Everyone"], ...[...buyers.entries()].map(([key, group]) => [key, group.name])].map(([value, label]) =>
        <button key={value} type="button" className="chip" aria-pressed={value === activeFilter} onClick={() => setFilter(value === activeFilter ? "all" : value)}>{label}</button>)}
    </div>}
    {!data.items.length && <ScreenState title="List empty" />}
    {items.map(item => {
      const price = item.discount_price ?? item.regular_price;
      const open = editing === item.item_in_list_id;
      const editable = item.item_id != null;
      return <div key={item.item_in_list_id} className={"card money-row trip-item" + (open ? " editing" : "")}
        onClick={editable && !open ? () => setEditing(item.item_in_list_id) : undefined}>
        <ItemThumb path={item.image_path} size="small" />
        <span className="grow"><span className="money-name">{item.item_name ?? "Removed item"}</span>
          <span className="list-meta">{item.quantity ?? 0}{price != null && <> × {money(price)}{item.discount_price != null && <span className="sale-tag">Sale</span>}</>} / {item.buyer_name ?? "Unassigned"}</span></span>
        {open
          ? <InlinePrice item={item} onCancel={() => setEditing(null)} onSave={(regular, sale) => savePrices(item, regular, sale)} />
          : <button type="button" className="amount price-button" disabled={!editable} aria-label={`Edit price of ${item.item_name ?? "item"}`}
            onClick={e => { e.stopPropagation(); setEditing(item.item_in_list_id); }}>{money(price == null ? null : price * (item.quantity ?? 0))}</button>}
      </div>;
    })}
  </div></Page>;
}

/** Edits one item's unit price in place. "Sale" makes it a one-time price for this trip; otherwise it sets the regular price. */
function InlinePrice({ item, onSave, onCancel }: { item: FlattenedShoppingListItem; onSave: (regular: number | null, sale: number | null) => void; onCancel: () => void }) {
  const [sale, setSale] = useState(item.discount_price != null);
  const [text, setText] = useState(priceInput(item.discount_price ?? item.regular_price));
  // An empty sale price removes the sale; the regular price cannot be cleared.
  const valid = validPrice(text) && (sale || text !== "" || item.regular_price == null);
  function save() {
    if (!valid) return;
    const value = parsePrice(text);
    if (sale) onSave(null, value);
    else if (value == null) onCancel();
    else onSave(value, null);
  }
  return <form className="inline-price" onSubmit={e => { e.preventDefault(); save(); }} onKeyDown={e => { if (e.key === "Escape") onCancel(); }}>
    <button type="button" className="chip sale-toggle" aria-pressed={sale} onClick={() => setSale(!sale)}>Sale</button>
    <label className="inline-price-field"><span aria-hidden="true">$</span>
      <input value={text} onChange={e => setText(formatPriceInput(e.target.value))} inputMode="decimal" placeholder="0.00" autoFocus autoComplete="off"
        aria-label={sale ? "Sale price per item on this trip" : "Regular price per item"} /></label>
    <button type="submit" className="icon-button" disabled={!valid} aria-label="Save price"><Icon path={mdiCheck} size={22} color={colors.primary} /></button>
    <button type="button" className="icon-button" onClick={onCancel} aria-label="Cancel"><Icon path={mdiClose} size={22} color={colors.muted} /></button>
  </form>;
}
