import { AuthPanel } from './components/AuthPanel';
import { DashboardOverview } from './components/DashboardOverview';
import { JobDetailPanel } from './components/JobDetailPanel';
import { JobList } from './components/JobList';
import { NotificationCenter } from './components/NotificationCenter';
import { UploadPanel } from './components/UploadPanel';
import { Button } from './components/ui/Button';
import { useMediaWorkbench } from './hooks/useMediaWorkbench';

export function App() {
  const workbench = useMediaWorkbench();

  if (workbench.booting) {
    return <main className="grid min-h-screen place-items-center font-mono text-sm font-bold uppercase tracking-[0.14em] text-ink">Restoring review bench…</main>;
  }

  if (!workbench.session) {
    return (
      <AuthPanel
        error={workbench.authError}
        loading={workbench.authLoading}
        onLogin={workbench.handleLogin}
        onSignup={workbench.handleSignup}
      />
    );
  }

  return (
    <main className="min-h-screen p-4 sm:p-6 lg:p-10">
      <header className="mx-auto mb-5 flex max-w-[86rem] flex-wrap items-center justify-between gap-4">
        <div>
          <p className="mb-2 font-mono text-xs font-bold uppercase tracking-[0.14em] text-signal">Content validation</p>
          <h1 className="font-display text-5xl leading-none tracking-[-0.055em] sm:text-6xl lg:text-7xl">Media review bench</h1>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-3">
          <NotificationCenter jobs={workbench.jobs} onSelect={workbench.selectJob} />
          <span className="rounded-full border border-ink/10 bg-white/55 px-3 py-2 text-sm text-ink/70">{workbench.session.user.name}</span>
          <Button variant="ghost" type="button" onClick={workbench.handleLogout}>Sign out</Button>
        </div>
      </header>

      <DashboardOverview jobs={workbench.jobs} selectedJobId={workbench.selectedJob?.id ?? workbench.selectedJobId} previewFile={workbench.jobFile} previewLoading={workbench.fileLoading} previewError={workbench.previewError} />

      <section className="mx-auto grid max-w-[86rem] gap-5 lg:grid-cols-[minmax(20rem,0.82fr)_minmax(0,1.18fr)]">
        <div className="grid content-start gap-5">
          <UploadPanel loading={workbench.uploadLoading} error={workbench.uploadError} onUpload={workbench.handleUpload} />
          <JobList
            jobs={workbench.jobs}
            error={workbench.jobsError}
            selectedJobId={workbench.selectedJob?.id ?? workbench.selectedJobId}
            loading={workbench.jobsLoading}
            onSelect={workbench.selectJob}
            onRefresh={() => void workbench.refreshJobs()}
          />
        </div>
        <JobDetailPanel
          job={workbench.selectedJob}
          file={workbench.jobFile}
          loading={workbench.detailLoading}
          fileLoading={workbench.fileLoading}
          retrying={workbench.retrying}
          streamError={workbench.streamError}
          onOpenFile={workbench.handleOpenFile}
          onRetry={workbench.handleRetry}
        />
      </section>
    </main>
  );
}
