import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import "./styles/office.css";
import { AuthGate } from "./auth/AuthGate";
import { Shell } from "./shell/Shell";
import { Today } from "./today/Today";
import { MoneyPage } from "./money/MoneyPage";
import { EntriesPage } from "./money/EntriesPage";
import { GoalsPage } from "./money/GoalsPage";
import { InvoicesPage } from "./invoices/InvoicesPage";
import { InvoiceEditor } from "./invoices/InvoiceEditor";
import { PublicInvoice } from "./invoices/PublicInvoice";
import { Soon } from "./soon/Soon";
import { TrainingPage } from "./training/TrainingPage";
import { LibraryPage } from "./training/LibraryPage";
import { WorkoutBuilder } from "./training/WorkoutBuilder";
import { SessionPage } from "./training/SessionPage";
import { ContactsPage } from "./work/ContactsPage";
import { BrainPage } from "./mind/BrainPage";
import { JournalPage } from "./mind/JournalPage";
import { LeadsPage, OutreachSession } from "./work/LeadsPage";

const qc = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 1 } } });
const soon = ["productions", "nutrition", "pages", "whiteboards", "gallery", "vault"];

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={qc}>
      <BrowserRouter>
        <Routes>
          {/* Clients open their invoice here, signed out. */}
          <Route path="/i/:token" element={<PublicInvoice />} />
          <Route path="*" element={
            <AuthGate>
              <Routes>
                {/* Session mode takes the whole phone screen. */}
                <Route path="training/s/:id" element={<SessionPage />} />
                <Route element={<Shell />}>
                  <Route path="training" element={<TrainingPage />} />
                  <Route path="contacts" element={<ContactsPage />} />
                  <Route path="brain" element={<BrainPage />} />
                  <Route path="journal" element={<JournalPage />} />
                  <Route path="leads" element={<LeadsPage />} />
                  <Route path="leads/session" element={<OutreachSession />} />
                  <Route path="training/library" element={<LibraryPage />} />
                  <Route path="training/w/:id" element={<WorkoutBuilder />} />
                  <Route index element={<Today />} />
                  <Route path="money" element={<MoneyPage />} />
                  <Route path="money/entries" element={<EntriesPage />} />
                  <Route path="money/goals" element={<GoalsPage />} />
                  <Route path="invoices" element={<InvoicesPage />} />
                  <Route path="invoices/:id" element={<InvoiceEditor />} />
                  {soon.map((s) => <Route key={s} path={s} element={<Soon id={s} />} />)}
                  <Route path="*" element={<p className="empty">Nothing here. <a href="/">Back to Today</a></p>} />
                </Route>
              </Routes>
            </AuthGate>
          } />
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
