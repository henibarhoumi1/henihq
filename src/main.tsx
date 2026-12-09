import { lazy, StrictMode, Suspense, type ComponentType } from "react";
import { createRoot } from "react-dom/client";
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import "./styles/office.css";
import { AuthGate } from "./auth/AuthGate";
import { Shell } from "./shell/Shell";
import { Today } from "./today/Today";
import { Toasts } from "./components/Toast";
import { clearCache, persist, restore } from "./lib/persist";
import { supabase } from "./lib/supabase";
import { registerWorker } from "./lib/push";
import { flush } from "./lib/queue";
import { report, watchProblems } from "./lib/report";

// Where the whiteboard library looks for its fonts first (it falls back to esm.sh, allowed for fonts only).
(window as unknown as { EXCALIDRAW_ASSET_PATH: string }).EXCALIDRAW_ASSET_PATH = `${location.origin}/excalidraw/`;
// Each section loads when you first open it, so HQ starts fast; the menu preloads them in the background.
const page = <T,>(load: () => Promise<T>, name: keyof T) =>
  lazy(() => load().then((m) => ({ default: m[name] as unknown as ComponentType })));
const loaders = {
  money: () => import("./money/MoneyPage"),
  entries: () => import("./money/EntriesPage"),
  goals: () => import("./money/GoalsPage"),
  stats: () => import("./money/StatsPage"),
  plan: () => import("./money/PlanPage"),
  invoices: () => import("./invoices/InvoicesPage"),
  invoice: () => import("./invoices/InvoiceEditor"),
  publicInvoice: () => import("./invoices/PublicInvoice"),
  training: () => import("./training/TrainingPage"),
  library: () => import("./training/LibraryPage"),
  builder: () => import("./training/WorkoutBuilder"),
  session: () => import("./training/SessionPage"),
  contacts: () => import("./work/ContactsPage"),
  leads: () => import("./work/LeadsPage"),
  brain: () => import("./mind/BrainPage"),
  journal: () => import("./mind/JournalPage"),
  pages: () => import("./studio/PagesPage"),
  boards: () => import("./studio/BoardsPage"),
  productions: () => import("./studio/ProductionsPage"),
  production: () => import("./studio/ProductionScreen"),
  gallery: () => import("./studio/GalleryPage"),
  nutrition: () => import("./body/NutritionPage"),
  recipes: () => import("./body/RecipesPage"),
  vault: () => import("./vault/VaultPage"),
  tools: () => import("./tools/ToolsPage"),
  creative: () => import("./life/LibraryPage"),
  media: () => import("./life/MediaPage"),
  wishlist: () => import("./life/WishlistPage"),
  ventures: () => import("./ventures/VenturesPage"),
  venture: () => import("./ventures/VentureScreen"),
  settings: () => import("./shell/SettingsPage"),
  todo: () => import("./todo/TodoPage"),
  styleguide: () => import("./styleguide/StyleGuide"),
};
const MoneyPage = page(loaders.money, "MoneyPage"),
  EntriesPage = page(loaders.entries, "EntriesPage"),
  GoalsPage = page(loaders.goals, "GoalsPage");
const StatsPage = page(loaders.stats, "StatsPage"),
  PlanPage = page(loaders.plan, "PlanPage");
const InvoicesPage = page(loaders.invoices, "InvoicesPage"),
  InvoiceEditor = page(loaders.invoice, "InvoiceEditor"),
  PublicInvoice = page(loaders.publicInvoice, "PublicInvoice");
const TrainingPage = page(loaders.training, "TrainingPage"),
  LibraryPage = page(loaders.library, "LibraryPage"),
  WorkoutBuilder = page(loaders.builder, "WorkoutBuilder"),
  SessionPage = page(loaders.session, "SessionPage");
const ContactsPage = page(loaders.contacts, "ContactsPage"),
  LeadsPage = page(loaders.leads, "LeadsPage"),
  OutreachSession = page(loaders.leads, "OutreachSession");
const BrainPage = page(loaders.brain, "BrainPage"),
  JournalPage = page(loaders.journal, "JournalPage");
const PagesPage = page(loaders.pages, "PagesPage"),
  PageScreen = page(loaders.pages, "PageScreen"),
  SharedPage = page(loaders.pages, "SharedPage");
const BoardsPage = page(loaders.boards, "BoardsPage"),
  BoardScreen = page(loaders.boards, "BoardScreen"),
  SharedBoard = page(loaders.boards, "SharedBoard");
const ProductionsPage = page(loaders.productions, "ProductionsPage"),
  ProductionScreen = page(loaders.production, "ProductionScreen"),
  GalleryPage = page(loaders.gallery, "GalleryPage");
const NutritionPage = page(loaders.nutrition, "NutritionPage"),
  RecipesPage = page(loaders.recipes, "RecipesPage"),
  VaultPage = page(loaders.vault, "VaultPage");
const ToolsPage = page(loaders.tools, "ToolsPage"),
  CreativeLibrary = page(loaders.creative, "LibraryPage"),
  MediaPage = page(loaders.media, "MediaPage"),
  WishlistPage = page(loaders.wishlist, "WishlistPage");
const TodoPage = page(loaders.todo, "TodoPage"),
  StyleGuide = page(loaders.styleguide, "StyleGuide");
const VenturesPage = page(loaders.ventures, "VenturesPage"),
  VentureScreen = page(loaders.venture, "VentureScreen"),
  SettingsPage = page(loaders.settings, "SettingsPage");

// Warm the next pages once the first screen is up, while the browser is idle. On a phone only the daily
// ones (money, food, tools, training), so an older iPhone isn't busy parsing pages you may not open.
const idle = (f: () => void) =>
  "requestIdleCallback" in window
    ? (
        window as unknown as { requestIdleCallback: (f: () => void, o?: { timeout: number }) => void }
      ).requestIdleCallback(f, { timeout: 4000 })
    : setTimeout(f, 1500);
const phone =
  matchMedia("(max-width: 760px)").matches || (navigator as unknown as { deviceMemory?: number }).deviceMemory! <= 4;
const saveData = (navigator as unknown as { connection?: { saveData?: boolean } }).connection?.saveData;
if (!saveData)
  setTimeout(
    () => {
      const all = phone ? [loaders.todo, loaders.nutrition, loaders.training, loaders.money] : Object.values(loaders);
      let i = 0;
      const next = () => {
        if (i < all.length) {
          void all[i++]().catch(() => {});
          idle(next);
        }
      };
      idle(next);
    },
    phone ? 4000 : 2500,
  );

watchProblems();
const qc = new QueryClient({
  // Every failed load or save is kept in Settings → Problems.
  queryCache: new QueryCache({ onError: (e, q) => report(`Loading ${String(q.queryKey[0])}`, e) }),
  mutationCache: new MutationCache({ onError: (e) => report("Saving", e) }),
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      gcTime: 24 * 3600e3,
      retry: 2,
      retryDelay: (n) => Math.min(800 * 2 ** n, 6000),
      refetchOnWindowFocus: true,
    },
    mutations: { retry: 0 },
  },
});
restore(qc);
window.addEventListener("hq:synced", () => void qc.invalidateQueries());
persist(qc);
registerWorker();
void flush(); // send anything typed while offline last time
supabase.auth.onAuthStateChange((e) => {
  if (e === "SIGNED_OUT") {
    clearCache();
    qc.clear();
  }
});

const Loading = () => (
  <div className="page-loading" aria-label="Loading">
    <div className="skeleton" style={{ height: 56, width: "40%" }} />
    <div className="skeleton" style={{ height: 220 }} />
    <div className="skeleton" style={{ height: 160 }} />
  </div>
);
const Wrap = ({ children }: { children: React.ReactNode }) => <Suspense fallback={<Loading />}>{children}</Suspense>;

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={qc}>
      <BrowserRouter>
        <Toasts />
        <Routes>
          {/* Clients open their invoice here, signed out. */}
          <Route
            path="/i/:token"
            element={
              <Wrap>
                <PublicInvoice />
              </Wrap>
            }
          />
          <Route
            path="/p/:token"
            element={
              <Wrap>
                <SharedPage />
              </Wrap>
            }
          />
          <Route
            path="/b/:token"
            element={
              <Wrap>
                <SharedBoard />
              </Wrap>
            }
          />
          <Route
            path="*"
            element={
              <AuthGate>
                <Routes>
                  {/* Session mode takes the whole phone screen. */}
                  <Route
                    path="training/s/:id"
                    element={
                      <Wrap>
                        <SessionPage />
                      </Wrap>
                    }
                  />
                  <Route element={<Shell />}>
                    <Route index element={<Today />} />
                    <Route
                      path="money"
                      element={
                        <Wrap>
                          <MoneyPage />
                        </Wrap>
                      }
                    />
                    <Route
                      path="money/plan"
                      element={
                        <Wrap>
                          <PlanPage />
                        </Wrap>
                      }
                    />
                    <Route
                      path="money/entries"
                      element={
                        <Wrap>
                          <EntriesPage />
                        </Wrap>
                      }
                    />
                    <Route
                      path="money/goals"
                      element={
                        <Wrap>
                          <GoalsPage />
                        </Wrap>
                      }
                    />
                    <Route
                      path="money/stats"
                      element={
                        <Wrap>
                          <StatsPage />
                        </Wrap>
                      }
                    />
                    <Route
                      path="invoices"
                      element={
                        <Wrap>
                          <InvoicesPage />
                        </Wrap>
                      }
                    />
                    <Route
                      path="invoices/:id"
                      element={
                        <Wrap>
                          <InvoiceEditor />
                        </Wrap>
                      }
                    />
                    <Route
                      path="ventures"
                      element={
                        <Wrap>
                          <VenturesPage />
                        </Wrap>
                      }
                    />
                    <Route
                      path="ventures/:id"
                      element={
                        <Wrap>
                          <VentureScreen />
                        </Wrap>
                      }
                    />
                    <Route
                      path="leads"
                      element={
                        <Wrap>
                          <LeadsPage />
                        </Wrap>
                      }
                    />
                    <Route
                      path="leads/session"
                      element={
                        <Wrap>
                          <OutreachSession />
                        </Wrap>
                      }
                    />
                    <Route
                      path="contacts"
                      element={
                        <Wrap>
                          <ContactsPage />
                        </Wrap>
                      }
                    />
                    <Route
                      path="productions"
                      element={
                        <Wrap>
                          <ProductionsPage />
                        </Wrap>
                      }
                    />
                    <Route
                      path="productions/:id"
                      element={
                        <Wrap>
                          <ProductionScreen />
                        </Wrap>
                      }
                    />
                    <Route
                      path="brain"
                      element={
                        <Wrap>
                          <BrainPage />
                        </Wrap>
                      }
                    />
                    <Route
                      path="journal"
                      element={
                        <Wrap>
                          <JournalPage />
                        </Wrap>
                      }
                    />
                    <Route
                      path="training"
                      element={
                        <Wrap>
                          <TrainingPage />
                        </Wrap>
                      }
                    />
                    <Route
                      path="training/library"
                      element={
                        <Wrap>
                          <LibraryPage />
                        </Wrap>
                      }
                    />
                    <Route
                      path="training/w/:id"
                      element={
                        <Wrap>
                          <WorkoutBuilder />
                        </Wrap>
                      }
                    />
                    <Route
                      path="nutrition"
                      element={
                        <Wrap>
                          <NutritionPage />
                        </Wrap>
                      }
                    />
                    <Route
                      path="nutrition/recipes"
                      element={
                        <Wrap>
                          <RecipesPage />
                        </Wrap>
                      }
                    />
                    <Route
                      path="library"
                      element={
                        <Wrap>
                          <CreativeLibrary />
                        </Wrap>
                      }
                    />
                    <Route
                      path="pages"
                      element={
                        <Wrap>
                          <PagesPage />
                        </Wrap>
                      }
                    />
                    <Route
                      path="pages/:id"
                      element={
                        <Wrap>
                          <PageScreen />
                        </Wrap>
                      }
                    />
                    <Route
                      path="whiteboards"
                      element={
                        <Wrap>
                          <BoardsPage />
                        </Wrap>
                      }
                    />
                    <Route
                      path="whiteboards/:id"
                      element={
                        <Wrap>
                          <BoardScreen />
                        </Wrap>
                      }
                    />
                    <Route
                      path="gallery"
                      element={
                        <Wrap>
                          <GalleryPage />
                        </Wrap>
                      }
                    />
                    <Route
                      path="tools"
                      element={
                        <Wrap>
                          <ToolsPage />
                        </Wrap>
                      }
                    />
                    <Route
                      path="todo"
                      element={
                        <Wrap>
                          <TodoPage />
                        </Wrap>
                      }
                    />
                    <Route
                      path="styleguide"
                      element={
                        <Wrap>
                          <StyleGuide />
                        </Wrap>
                      }
                    />
                    <Route
                      path="lists"
                      element={
                        <Wrap>
                          <MediaPage />
                        </Wrap>
                      }
                    />
                    <Route
                      path="wishlist"
                      element={
                        <Wrap>
                          <WishlistPage />
                        </Wrap>
                      }
                    />
                    <Route
                      path="vault"
                      element={
                        <Wrap>
                          <VaultPage />
                        </Wrap>
                      }
                    />
                    <Route
                      path="settings"
                      element={
                        <Wrap>
                          <SettingsPage />
                        </Wrap>
                      }
                    />
                    <Route
                      path="*"
                      element={
                        <p className="empty">
                          Nothing here. <a href="/">Back to Today</a>
                        </p>
                      }
                    />
                  </Route>
                </Routes>
              </AuthGate>
            }
          />
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
