import {
  type ReactNode, useCallback, useEffect, useMemo, useState,
} from "react";
import { Link, Navigate, Route, Routes } from "react-router-dom";
import { getVpc2Data } from "../../api/vpc2";
import { Page } from "../../components/layout/Layout";
import { BTN_PRIMARY } from "../../components/ui/Modal";
import { SidePanel } from "../../components/ui/SidePanel";
import {
  EmptyCard, ErrorNote, Loading,
} from "../../components/ui/states";
import {
  OfferDetails, OfferListPanel,
} from "../../components/vpc2/panels";
import { useFetch } from "../../hooks/useFetch";
import { useSession } from "../../hooks/useSession";
import {
  type PanelSpec, type Vpc2State, Vpc2Context, forget, useKept,
} from "../../hooks/useVpc2";
import { type FilterValues, applyFilters } from "../../lib/vpc2/filters";
import { buildModel } from "../../lib/vpc2/model";
import type { Model, Offer } from "../../lib/vpc2/types";
import CphiPage from "./CphiPage";
import ForecastPage from "./ForecastPage";
import FunnelPage from "./FunnelPage";
import NorPage from "./NorPage";
import SearchesPage from "./SearchesPage";
import SignalsPage from "./SignalsPage";
import SourcePage from "./SourcePage";
import TrademarksPage from "./TrademarksPage";

interface Loaded {
  user: number;
  etag: string;
  model: Model | null;
}

let last: Loaded | null = null;

async function load(user: number, signal: AbortSignal): Promise<Loaded> {
  const { etag, payload } = await getVpc2Data(signal);
  if (last?.user !== user) forget();
  else if (etag && last.etag === etag) return last;
  last = { user, etag, model: payload.loaded ? buildModel(payload) : null };
  return last;
}

export default function Vpc2Root({ market = null }: { market?: string | null }) {
  const { user, can } = useSession();
  const id = user?.id ?? 0;
  const data = useFetch(
    (signal) => load(id, signal), [id], "Не удалось загрузить данные ВПЦ",
  );
  const [ready] = useState(() => (last?.user === id ? last : null));
  const loaded = data.data ?? ready;

  if (!loaded && data.error) {
    return <Page><ErrorNote>{data.error}</ErrorNote></Page>;
  }
  if (!loaded) {
    return (
      <Page>
        <Loading className="py-24" label="Загружаем выгрузку ВПЦ…" />
      </Page>
    );
  }
  if (!loaded.model) {
    return (
      <Page>
        <EmptyCard
          title="Выгрузка ВПЦ ещё не загружена"
          description="ВПЦ2 считается по той же выгрузке, что и раздел ВПЦ."
        >
          {can("upload:vpc") && (
            <Link to="/imports" className={BTN_PRIMARY}>
              Загрузить выгрузку
            </Link>
          )}
        </EmptyCard>
      </Page>
    );
  }
  return <Section model={loaded.model} market={market} />;
}

function Section({ model, market }: { model: Model; market: string | null }) {
  const [panels, setPanels] = useState<PanelSpec[]>([]);
  const [note, setNote] = useState("");
  const base = market ? `/market/${market}/vpc2` : "/vpc2";
  const offers = useMemo(
    () => (market
      ? model.offers.filter((x) => x.country === market)
      : model.offers),
    [model, market],
  );

  const openPanel = useCallback(
    (panel: PanelSpec) => setPanels((all) => [...all, panel]), [],
  );
  const closePanel = useCallback(
    () => setPanels((all) => all.slice(0, -1)), [],
  );
  const openCard = useCallback((offer: Offer) => openPanel({
    title: offer.tm || offer.gen,
    eyebrow: `№ ${offer.no}, ${offer.country}, ${offer.maker}`,
    width: 620,
    body: <OfferDetails offer={offer} />,
  }), [openPanel]);
  const openList = useCallback<Vpc2State["openList"]>(
    (title, list, options) => openPanel({
      title,
      width: 1240,
      body: <OfferListPanel title={title} offers={list} options={options} />,
    }), [openPanel],
  );

  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => setNote(""), 5000);
    return () => clearTimeout(timer);
  }, [note]);

  const shell = useMemo(() => ({
    model, market, base, offers, openCard, openList, openPanel, closePanel,
    notify: setNote, filters: {}, filtered: offers, setFilters: () => {},
  }), [
    model, market, base, offers, openCard, openList, openPanel, closePanel,
  ]);

  return (
    <Vpc2Context value={shell}>
      <div className="vpc2 contents">
        <Filtered shell={shell}>
          <Tabs />
          {panels.length > 0 && (
            <SidePanel
              onClose={closePanel}
              width={panels.at(-1)!.width}
              eyebrow={panels.at(-1)!.eyebrow}
              title={panels.at(-1)!.title}
            >
              {panels.map((panel, i) => (
                <div
                  key={i}
                  hidden={i < panels.length - 1}
                  className={i < panels.length - 1
                    ? undefined : "flex min-w-0 flex-col gap-7"}
                >
                  {panel.body}
                </div>
              ))}
            </SidePanel>
          )}
        </Filtered>
      </div>
      {note && (
        <div
          role="status"
          className="anim-pop fixed bottom-6 left-1/2 z-50 max-w-[90vw] -translate-x-1/2 rounded-full bg-fg px-5 py-3 text-sm text-white shadow-pop"
        >
          {note}
        </div>
      )}
    </Vpc2Context>
  );
}

function Filtered({
  shell, children,
}: {
  shell: Vpc2State;
  children: ReactNode;
}) {
  const [filters, setFilters] = useKept<FilterValues>("filters", {});
  const value = useMemo<Vpc2State>(() => ({
    ...shell, filters, setFilters,
    filtered: applyFilters(shell.offers, filters),
  }), [shell, filters, setFilters]);
  return <Vpc2Context value={value}>{children}</Vpc2Context>;
}

function Tabs() {
  return (
    <Routes>
      <Route index element={<SignalsPage />} />
      <Route path="source" element={<SourcePage />} />
      <Route path="funnel" element={<FunnelPage />} />
      <Route path="trademarks" element={<TrademarksPage />} />
      <Route path="nor" element={<NorPage />} />
      <Route path="forecast" element={<ForecastPage />} />
      <Route path="searches" element={<SearchesPage />} />
      <Route path="cphi" element={<CphiPage />} />
      <Route path="*" element={<Navigate to="." replace />} />
    </Routes>
  );
}
