"use client";

import { useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { deleteProduct, deleteProvider, placeOrder } from "@/lib/actions/stock";
import { formatStockQty, onHandInPacks } from "@/lib/stock-pack";
import { stockLevel } from "@/lib/design-meta";
import { InventoryTab } from "@/components/portal/stock/inventory-tab";
import { MovementsTab } from "@/components/portal/stock/movements-tab";
import type { RoomDestOption } from "@/lib/stock-dest-options";
import { PhoneActionBar } from "@/components/portal/stock/phone-action-bar";
import { OrderTab } from "@/components/portal/stock/order-tab";
import { ProvidersTab } from "@/components/portal/stock/providers-tab";
import { StockItemForm } from "@/components/portal/stock/stock-item-form";
import { UnitsModal } from "@/components/portal/stock/units-modal";
import { ProviderForm } from "@/components/portal/stock/provider-form";
import { RecordMovementModal, type RecordMode, type RecordMovementStart } from "@/components/portal/stock/record-movement-modal";
import { ItemHistoryModal } from "@/components/portal/stock/item-history-modal";
import { ConfirmDeleteModal } from "@/components/portal/stock/confirm-delete-modal";
import type { OrderCategory, OrderRow, CartGroup, CartLine } from "@/components/portal/stock/order-tab";
import type { Provider, Product, StockMovement, Order } from "@/types/domain";
import { StockStoreSwitcher } from "@/components/portal/stock/stock-store-switcher";
import { DEFAULT_STOCK_STORE, STOCK_STORES, type StockStore } from "@/lib/stock-stores";

type Tab = "inventory" | "movements" | "order" | "providers";

const TABS: { key: Tab; label: string }[] = [
  { key: "inventory", label: "Inventory" },
  { key: "movements", label: "In/out" },
  { key: "order", label: "Order" },
  { key: "providers", label: "Providers" },
];

// Header action button label swaps per tab (in/out has its own two buttons).
const HEADER_ACTION_LABEL: Partial<Record<Tab, string>> = {
  inventory: "+ Add item",
  order: "Auto-fill reorder",
  providers: "+ Add provider",
};

interface StockViewProps {
  providers: Provider[];
  products: Product[];
  movements: StockMovement[];
  orders: Order[];
  units: string[];
  /** Room register for both homes, behind the issue-to picker. */
  roomOptions: RoomDestOption[];
}

export function StockView({ providers, products: allProducts, movements: allMovements, orders: allOrders, units, roomOptions }: StockViewProps) {
  // The screen shows ONE store at a time. Everything below works on the
  // store-scoped `products` / `movements` / `orders`, so each tab, KPI and the
  // order cart only ever see the store on screen.
  const [store, setStore] = useState<StockStore>(DEFAULT_STOCK_STORE);
  const products = useMemo(() => allProducts.filter((p) => p.store === store), [allProducts, store]);
  const otherProducts = useMemo(() => allProducts.filter((p) => p.store !== store), [allProducts, store]);
  const movements = useMemo(() => {
    const ids = new Set(products.map((p) => p.id));
    return allMovements.filter((m) => ids.has(m.productId));
  }, [allMovements, products]);
  // Orders are split per provider, not per store, so keep only this store's
  // lines and drop orders left with none.
  const orders = useMemo(() => {
    const ids = new Set(products.map((p) => p.id));
    return allOrders
      .map((o) => ({ ...o, lines: o.lines.filter((l) => ids.has(l.productId)) }))
      .filter((o) => o.lines.length > 0);
  }, [allOrders, products]);
  const storeCounts = useMemo(() => {
    const counts = Object.fromEntries(STOCK_STORES.map((s) => [s.id, { items: 0, low: 0 }])) as Record<StockStore, { items: number; low: number }>;
    for (const p of allProducts) {
      counts[p.store].items++;
      if (onHandInPacks(p) < p.par) counts[p.store].low++;
    }
    return counts;
  }, [allProducts]);

  // "On order" KPI: line count across every placed (not draft) order.
  const onOrderCount = orders
    .filter((o) => o.status === "placed")
    .reduce((a, o) => a + o.lines.length, 0);

  const [tab, setTab] = useState<Tab>("inventory");

  // Inventory item form: itemFormOpen + editProduct together decide add vs
  // edit - editProduct stays null for "+ Add item".
  const [itemFormOpen, setItemFormOpen] = useState(false);
  const [editProduct, setEditProduct] = useState<Product | null>(null);
  const [historyProduct, setHistoryProduct] = useState<Product | null>(null);
  const [unitsOpen, setUnitsOpen] = useState(false);
  const unitUsage = useMemo(() => {
    const usage: Record<string, number> = {};
    for (const p of allProducts) {
      for (const u of [p.unit, p.smallUnit]) if (u) usage[u] = (usage[u] ?? 0) + 1;
    }
    return usage;
  }, [allProducts]);
  const [record, setRecord] = useState<(RecordMovementStart & { seq: number }) | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<{ label: string; onConfirm: () => void } | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  // Provider form: providerFormOpen + editProvider together decide add vs
  // edit - editProvider stays null for "+ Add provider".
  const [providerFormOpen, setProviderFormOpen] = useState(false);
  const [editProvider, setEditProvider] = useState<Provider | null>(null);

  // Order draft: cart[productId] = qty. orderPlaced flips true after a
  // successful placeOrder() and resets on any further cart edit.
  const [cart, setCart] = useState<Record<string, number>>({});
  const [orderPlaced, setOrderPlaced] = useState(false);
  const [orderError, setOrderError] = useState<string | null>(null);

  // Switching store drops the draft cart: it belongs to the store it was built in.
  function switchStore(next: StockStore) {
    if (next === store) return;
    setStore(next);
    setCart({});
    setOrderPlaced(false);
    setOrderError(null);
  }

  const providerName = useMemo(() => {
    const byId = new Map(providers.map((p) => [p.id, p.name] as const));
    return (id: string) => byId.get(id) ?? "No provider";
  }, [providers]);

  // Catalog grouped by category (first-seen order), rows carry the current
  // draft qty for that product.
  const orderCats: OrderCategory[] = useMemo(() => {
    const seen: string[] = [];
    for (const p of products) if (!seen.includes(p.cat)) seen.push(p.cat);
    return seen.map((cat) => ({
      cat,
      items: products
        .filter((p) => p.cat === cat)
        .map((p): OrderRow => ({
          id: p.id,
          name: p.name,
          unit: p.packSize ? `${p.unit} of ${p.packSize} ${p.smallUnit}` : p.unit,
          provName: providerName(p.prov),
          priceLabel: `$${p.price.toFixed(2)}`,
          stockLabel: p.packSize ? `${formatStockQty(p.qtyNow, p)} / ${p.par}` : `${p.qtyNow} / ${p.par}`,
          stockColor: stockLevel(onHandInPacks(p), p.par).swatch.text,
          qty: cart[p.id] ?? 0,
        })),
    }));
  }, [products, providerName, cart]);

  // Draft cart split into one purchase order per provider.
  const cartGroups: CartGroup[] = useMemo(() => {
    const byProv = new Map<string, { product: Product; qty: number }[]>();
    for (const p of products) {
      const qty = cart[p.id] ?? 0;
      if (qty <= 0) continue;
      if (!byProv.has(p.prov)) byProv.set(p.prov, []);
      byProv.get(p.prov)!.push({ product: p, qty });
    }
    return Array.from(byProv.entries()).map(([prov, entries]) => {
      const lines: CartLine[] = entries.map(({ product, qty }) => ({
        id: product.id,
        qty,
        name: product.name,
        lineLabel: `$${(qty * product.price).toFixed(2)}`,
      }));
      const subtotal = entries.reduce((sum, { product, qty }) => sum + qty * product.price, 0);
      return { prov, provName: providerName(prov), subtotalLabel: `$${subtotal.toFixed(2)}`, lines };
    });
  }, [products, cart, providerName]);

  const cartCount = Object.values(cart).reduce((sum, qty) => sum + qty, 0);
  const poCount = cartGroups.length;
  const cartTotal = useMemo(
    () => products.reduce((sum, p) => sum + (cart[p.id] ?? 0) * p.price, 0),
    [products, cart],
  );
  const cartTotalLabel = `$${cartTotal.toFixed(2)}`;
  const cartEmpty = cartCount === 0;

  function setCartQty(id: string, qty: number) {
    setCart((prev) => {
      const next = { ...prev };
      if (qty <= 0) delete next[id];
      else next[id] = qty;
      return next;
    });
    setOrderPlaced(false);
    setOrderError(null);
  }

  function clearCart() {
    setCart({});
    setOrderPlaced(false);
    setOrderError(null);
  }

  async function placeCartOrder() {
    const fd = new FormData();
    fd.append("cart", JSON.stringify(cart));
    try {
      await placeOrder(fd);
      setCart({});
      setOrderPlaced(true);
      setOrderError(null);
    } catch (e) {
      setOrderError(e instanceof Error ? e.message : String(e));
    }
  }

  // Auto-fill reorder: top up every product below par to par.
  function autoFillReorder() {
    const next: Record<string, number> = {};
    for (const p of products) {
      const short = p.par - onHandInPacks(p);
      if (short > 0) next[p.id] = Math.ceil(short);
    }
    setCart(next);
    setOrderPlaced(false);
  }

  function onHeaderAction() {
    if (tab === "inventory") {
      setEditProduct(null);
      setItemFormOpen(true);
    } else if (tab === "movements") {
      setTab("inventory");
    } else if (tab === "order") {
      autoFillReorder();
    } else if (tab === "providers") {
      setEditProvider(null);
      setProviderFormOpen(true);
    }
  }

  function closeItemForm() {
    setItemFormOpen(false);
    setEditProduct(null);
  }

  function openEditItem(product: Product) {
    setEditProduct(product);
    setItemFormOpen(true);
  }

  // `seq` changes per entry so the modal remounts with fresh fields.
  function openRecord(start: RecordMovementStart) {
    setRecord((prev) => ({ ...start, seq: (prev?.seq ?? 0) + 1 }));
  }

  function recordFor(product: Product, dir: RecordMode) {
    setHistoryProduct(null);
    openRecord({ dir, productId: product.id });
  }

  function openHistory(id: string) {
    setHistoryProduct(products.find((p) => p.id === id) ?? null);
  }

  function requestDeleteProduct(product: Product) {
    setConfirmError(null);
    setConfirmDelete({
      label: product.name,
      onConfirm: async () => {
        const fd = new FormData();
        fd.set("id", product.id);
        try {
          await deleteProduct(fd);
          setConfirmDelete(null);
          setConfirmError(null);
        } catch (e) {
          setConfirmError(e instanceof Error ? e.message : String(e));
        }
      },
    });
  }

  function closeProviderForm() {
    setProviderFormOpen(false);
    setEditProvider(null);
  }

  function openEditProvider(provider: Provider) {
    setEditProvider(provider);
    setProviderFormOpen(true);
  }

  function requestDeleteProvider(provider: Provider) {
    setConfirmError(null);
    setConfirmDelete({
      label: provider.name,
      onConfirm: async () => {
        const fd = new FormData();
        fd.set("id", provider.id);
        try {
          await deleteProvider(fd);
          setConfirmDelete(null);
          setConfirmError(null);
        } catch (e) {
          setConfirmError(e instanceof Error ? e.message : String(e));
        }
      },
    });
  }

  // In the header on larger screens, pinned to the bottom on phones.
  const recordButtons = (["in", "out"] as const).map((dir) => (
      <button
        key={dir}
        type="button"
        disabled={products.length === 0}
        onClick={() => openRecord({ dir, productId: "" })}
        className={cn(
          "cursor-pointer rounded-[11px] px-5 py-2 text-[13.5px] font-semibold text-cream disabled:cursor-not-allowed disabled:opacity-40 max-sm:h-[50px] max-sm:text-[15px]",
          dir === "in" ? "bg-sage" : "bg-rust",
        )}
      >
        {dir === "in" ? "+ Stock in" : "− Stock out"}
      </button>
  ));

  return (
    <div className="mx-auto max-w-[1480px]">
      {/* One compact bar instead of a hero header, so items start high on the page. */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h1 className="font-serif text-[24px] font-semibold leading-tight text-ink max-sm:text-[21px]">Stock & supplies</h1>
        <div className="max-sm:order-3 max-sm:w-full">
          <StockStoreSwitcher value={store} onChange={switchStore} counts={storeCounts} />
        </div>
        <div className="ml-auto flex items-center gap-2">
        {tab === "inventory" && (
          <button
            type="button"
            onClick={() => setUnitsOpen(true)}
            className="cursor-pointer rounded-[11px] border border-line-soft bg-cream-2 px-4 py-[7px] text-[13.5px] font-semibold text-navy max-sm:px-3"
          >
            Units
          </button>
        )}
        {HEADER_ACTION_LABEL[tab] && (
          <Button
            onClick={onHeaderAction}
            className="h-auto rounded-[11px] bg-navy px-4 py-2 text-[13.5px] font-semibold text-cream hover:bg-navy/90"
          >
            {HEADER_ACTION_LABEL[tab]}
          </Button>
        )}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex gap-1 rounded-full border border-line-soft bg-toggle-track p-1 max-sm:grid max-sm:w-full max-sm:grid-cols-4">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={cn(
                "cursor-pointer rounded-full px-[18px] py-[7px] text-[13.5px] font-semibold transition max-sm:px-1 max-sm:py-[9px] max-sm:text-[13px]",
                tab === t.key ? "bg-navy-deep text-cream" : "text-ink-muted",
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
        {(tab === "inventory" || tab === "movements") && (
          <div className="grid grid-cols-2 gap-2 max-sm:hidden">{recordButtons}</div>
        )}
      </div>

      {tab === "inventory" && (
        <InventoryTab
          products={products}
          providers={providers}
          otherStore={{
            label: STOCK_STORES.find((s) => s.id !== store)!.label,
            products: otherProducts,
            onSwitch: () => switchStore(STOCK_STORES.find((s) => s.id !== store)!.id),
          }}
          onOrderCount={onOrderCount}
          onEdit={openEditItem}
          onHistory={openHistory}
          onRecord={recordFor}
        />
      )}
      {tab === "movements" && (
        <MovementsTab movements={movements} providers={providers} />
      )}
      {tab === "order" && (
        <OrderTab
          orderCats={orderCats}
          cartGroups={cartGroups}
          cartCount={cartCount}
          poCount={poCount}
          cartTotalLabel={cartTotalLabel}
          cartEmpty={cartEmpty}
          orderPlaced={orderPlaced}
          orderError={orderError}
          onSetQty={setCartQty}
          onPlace={placeCartOrder}
          onClear={clearCart}
        />
      )}
      {tab === "providers" && (
        <ProvidersTab
          providers={providers}
          onNewOrder={() => setTab("order")}
          onEdit={openEditProvider}
          onDelete={requestDeleteProvider}
        />
      )}

      {(tab === "inventory" || tab === "movements") && (
        <PhoneActionBar>
          <div className="grid grid-cols-2 gap-2">{recordButtons}</div>
        </PhoneActionBar>
      )}

      {itemFormOpen && (
        <StockItemForm
          product={editProduct}
          providers={providers}
          units={units}
          unitUsage={unitUsage}
          defaultStore={store}
          onClose={closeItemForm}
        />
      )}
      {unitsOpen && <UnitsModal units={units} usage={unitUsage} onClose={() => setUnitsOpen(false)} />}
      {providerFormOpen && (
        <ProviderForm provider={editProvider} onClose={closeProviderForm} />
      )}
      {record && (
        <RecordMovementModal
          key={record.seq}
          start={record}
          products={products}
          providers={providers}
          movements={allMovements}
          roomOptions={roomOptions}
          onNext={openRecord}
          onClose={() => setRecord(null)}
        />
      )}
      <ItemHistoryModal
        key={historyProduct?.id ?? "none"}
        open={historyProduct !== null}
        product={historyProduct}
        providerName={historyProduct ? providerName(historyProduct.prov) : ""}
        onRecord={recordFor}
        onEdit={(product) => {
          setHistoryProduct(null);
          openEditItem(product);
        }}
        onDelete={(product) => {
          setHistoryProduct(null);
          requestDeleteProduct(product);
        }}
        onClose={() => setHistoryProduct(null)}
      />
      <ConfirmDeleteModal
        open={confirmDelete !== null}
        label={confirmDelete?.label ?? ""}
        error={confirmError ?? undefined}
        onCancel={() => {
          setConfirmDelete(null);
          setConfirmError(null);
        }}
        onConfirm={confirmDelete?.onConfirm ?? (() => {})}
      />
    </div>
  );
}
