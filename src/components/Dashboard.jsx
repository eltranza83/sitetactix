import React, { useState, useEffect, useRef } from 'react';
import { RefreshCw, AlertCircle, FileSpreadsheet, X } from 'lucide-react';
import { STATUS_MESSAGES, getDriveErrorMessage, isAuthError } from '../services/appErrors';
import {
  filterContractorSuggestions,
  getCachedDashboardSpreadsheetId,
  loadCachedDashboard,
  loadProjectDashboardFromFolder,
  persistDashboardCache,
  persistDashboardSpreadsheetId
} from '../services/dashboardDrive';
import { SHEET_LAYOUT_V2 } from '../services/sheetV2';
import DashboardContractorSearch from './DashboardContractorSearch';
import DashboardKpiCards from './DashboardKpiCards';
import DashboardOverpaidNotice from './DashboardOverpaidNotice';
import DashboardTodayCheck from './DashboardTodayCheck';
import DashboardCostPerSqFt from './DashboardCostPerSqFt';
import DashboardTradeSections from './DashboardTradeSections';
import DashboardQuoteModal from './DashboardQuoteModal';
import { auditSpreadsheetHealth } from '../services/spreadsheetHealth';
import { listProjectQuoteFiles } from '../services/contractsService';
import { loadIssuesVault } from '../services/issuesDrive';
import {
  findOpenPunchItemsForSub,
  loadCachedProjectIssues,
  persistCachedProjectIssues
} from '../services/punchGuardrail';

export default function Dashboard({
  googleToken,
  activeProject,
  selectedFolder,
  onSessionExpired,
  onRequestConnect,
  onShowToast,
  history,
  drafts,
  onAcceptHistorySheetEdit,
  onRemoveHistoryEntry,
  onViewPhasePhotos,
  onViewPunchList,
  onOpenReceiptPdf,
  onTransactionsLoaded
}) {
  const [data, setData] = useState(() => loadCachedDashboard(localStorage, activeProject?.id));
  const [isCached, setIsCached] = useState(() => Boolean(loadCachedDashboard(localStorage, activeProject?.id)));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [sheetWarnings, setSheetWarnings] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedSub, setSelectedSub] = useState(null);
  const [expandedCategories, setExpandedCategories] = useState({});
  const [quoteModalState, setQuoteModalState] = useState({ open: false, mode: 'new', contract: null });
  const [quoteFiles, setQuoteFiles] = useState([]);
  const [projectIssues, setProjectIssues] = useState(() => loadCachedProjectIssues(localStorage, activeProject?.id));
  const [resolvedSpreadsheetId, setResolvedSpreadsheetId] = useState(
    () => activeProject?.spreadsheetId || getCachedDashboardSpreadsheetId(localStorage, activeProject?.id) || null
  );
  const requestIdRef = useRef(0);

  const loadDashboardData = async (forceInteractive = false) => {
    const requestId = ++requestIdRef.current;
    const targetProject = activeProject;
    const targetProjectId = targetProject?.id;
    const targetFolderId = selectedFolder?.id;
    const cached = loadCachedDashboard(localStorage, targetProjectId);

    if (!googleToken) {
      if (requestId !== requestIdRef.current) return;
      if (cached) {
        setData(cached);
        setIsCached(true);
        setError(null);
      } else {
        setError('Please connect your Google account in Settings to load the dashboard.');
      }
      if (forceInteractive && onRequestConnect) {
        onRequestConnect({ interactive: true });
      }
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const cachedSpreadsheetId = targetProject?.spreadsheetId || getCachedDashboardSpreadsheetId(localStorage, targetProjectId);
      const { spreadsheetId, data: parsedData } = await loadProjectDashboardFromFolder({
        accessToken: googleToken,
        projectFolderId: targetFolderId,
        cachedSpreadsheetId
      });
      if (requestId !== requestIdRef.current) return;
      setResolvedSpreadsheetId(spreadsheetId);
      if (spreadsheetId !== cachedSpreadsheetId) {
        persistDashboardSpreadsheetId(localStorage, targetProjectId, spreadsheetId);
      }
      setData(parsedData);
      setIsCached(false);
      setSelectedSub(prev => {
        if (!prev) return null;
        return (parsedData?.subcontractors || []).find(s => s.id === prev.id || s.phase === prev.phase) || null;
      });
      const healthAudit = auditSpreadsheetHealth(parsedData);
      setSheetWarnings(healthAudit.warnings);

      persistDashboardCache(localStorage, targetProjectId, parsedData);
      if (parsedData?.layout === SHEET_LAYOUT_V2 && Array.isArray(parsedData.transactions)) {
        onTransactionsLoaded?.(targetProject, parsedData.transactions);
      }

      // Quietly fetch Quote PDFs & Punch List items in parallel without blocking Dashboard render
      if (targetFolderId) {
        listProjectQuoteFiles(googleToken, targetFolderId)
          .then(files => {
            if (requestId === requestIdRef.current) setQuoteFiles(files);
          })
          .catch(() => {});

        loadIssuesVault(googleToken, targetFolderId)
          .then(({ issues }) => {
            if (requestId === requestIdRef.current && Array.isArray(issues)) {
              setProjectIssues(issues);
              persistCachedProjectIssues(localStorage, targetProjectId, issues);
            }
          })
          .catch(() => {});
      }
    } catch (err) {
      if (requestId !== requestIdRef.current) return;
      console.error(err);
      if (isAuthError(err)) {
        if (cached) {
          setData(cached);
          setIsCached(true);
          setError(null);
        }
        if (forceInteractive && onRequestConnect) {
          onRequestConnect({ interactive: true });
        } else if (onSessionExpired) {
          onSessionExpired({ interactive: false });
        }
        return;
      }

      const rawError = getDriveErrorMessage(err, 'load dashboard data');
      const isMissingSpreadsheet = String(err?.message || '').toLowerCase().includes('no spreadsheet found');
      const isFailedFetch = String(err?.message || '').toLowerCase().includes('failed to fetch');

      let customError;
      if (isMissingSpreadsheet) {
        customError = `No financial spreadsheet found in Google Drive folder for "${targetProject?.name || 'this project'}".`;
      } else if (isFailedFetch) {
        customError = 'Unable to connect to live Google Sheet (session may have expired or signal is offline).';
      } else {
        customError = rawError;
      }

      if (forceInteractive && isFailedFetch && onRequestConnect) {
        onRequestConnect({ interactive: true });
      }

      if (cached) {
        setData(cached);
        setIsCached(true);
        setError(`Showing saved snapshot: ${customError}`);
      } else {
        setData(null);
        setError(customError);
      }
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    requestIdRef.current += 1;
    const cached = loadCachedDashboard(localStorage, activeProject?.id);
    setResolvedSpreadsheetId(activeProject?.spreadsheetId || getCachedDashboardSpreadsheetId(localStorage, activeProject?.id) || null);
    if (cached) {
      setData(cached);
      setIsCached(true);
      if (cached?.layout === SHEET_LAYOUT_V2 && Array.isArray(cached.transactions)) {
        onTransactionsLoaded?.(activeProject, cached.transactions);
      }
    } else {
      setData(null);
      setIsCached(false);
    }
    setError(null);
    setSheetWarnings([]);
    setSelectedSub(null);
    setQuoteFiles([]);
    setProjectIssues(loadCachedProjectIssues(localStorage, activeProject?.id));

    if (activeProject && selectedFolder) {
      loadDashboardData();
    } else if (activeProject && !selectedFolder) {
      setLoading(false);
      setError(`No Google Drive folder linked to project "${activeProject.name}". Go to Settings to link a Drive folder.`);
    } else {
      setLoading(false);
      setError('Please select an active project in Settings to load the dashboard.');
    }
  }, [activeProject?.id, selectedFolder?.id, googleToken]);

  const suggestions = filterContractorSuggestions(data?.subcontractors, searchTerm);
  const isV2Layout = data?.layout === SHEET_LAYOUT_V2 || data?.projectInfo?.layout === SHEET_LAYOUT_V2;
  const hasAnyContracts = isV2Layout
    ? (Array.isArray(data?.contracts) && data.contracts.length > 0)
    : (Array.isArray(data?.subcontractors) && data.subcontractors.length > 0);
  const selectedSubOpenPunchItems = selectedSub
    ? findOpenPunchItemsForSub({
        issues: projectIssues,
        payee: selectedSub.payee,
        contracts: selectedSub.contracts,
        phase: selectedSub.phase
      })
    : [];

  const toggleCategory = (catName) => {
    setExpandedCategories(prev => ({
      ...prev,
      [catName]: !prev[catName]
    }));
  };

  const selectSubcontractor = (sub) => {
    setSelectedSub(sub);
    setSearchTerm('');
    setTimeout(() => {
      const el = document.getElementById('contractor-lookup-container');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }, 80);
  };

  if (!activeProject) {
    return (
      <div style={{ padding: '24px', textAlign: 'center', color: 'var(--color-zinc-400)' }}>
        <div className="settings-card" style={{ border: '1px solid var(--color-zinc-800)', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <AlertCircle size={32} style={{ color: 'var(--color-amber-500)', margin: '0 auto' }} />
          <h3 style={{ fontWeight: 700, color: '#fff' }}>No Project Selected</h3>
          <p style={{ fontSize: '0.85rem', color: 'var(--color-zinc-500)', lineHeight: '1.4' }}>
            Go to Settings and create or select an active project profile linked to a Google Drive folder to load your spreadsheet financial data.
          </p>
        </div>
      </div>
    );
  }

  if (!data && !googleToken) {
    return (
      <div style={{ padding: '24px', textAlign: 'center', color: 'var(--color-zinc-400)' }}>
        <div className="settings-card" style={{ border: '1px solid var(--color-zinc-800)', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <AlertCircle size={32} style={{ color: 'var(--color-amber-500)', margin: '0 auto' }} />
          <h3 style={{ fontWeight: 700, color: '#fff' }}>Google Drive Connection Required</h3>
          <p style={{ fontSize: '0.85rem', color: 'var(--color-zinc-500)', lineHeight: '1.4' }}>
            The dashboard reads financial data directly from your Google spreadsheet in real-time. Connect your Google account to view this page.
          </p>
          <button
            onClick={() => onRequestConnect?.({ interactive: true })}
            className="btn btn-primary"
            style={{ width: 'auto', margin: '6px auto 0', padding: '8px 16px', fontSize: '0.85rem' }}
          >
            Connect Google Drive
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* Header Info */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: '12px' }}>
        <div style={{ minWidth: 0 }}>
          <h2 className="font-editorial" style={{ fontSize: 'var(--text-heading)', lineHeight: 1.05, color: 'var(--st-text)', margin: 0 }}>Financial Dashboard</h2>
          {((data?.projectInfo?.address || data?.projectInfo?.cityStateZip) || isCached) && (
            <p style={{ fontSize: 'var(--text-sm)', color: 'var(--st-muted)', marginTop: '4px', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              {(data?.projectInfo?.address || data?.projectInfo?.cityStateZip) && (
                <span>
                  {[data.projectInfo.address, data.projectInfo.cityStateZip]
                    .map(part => String(part || '').trim())
                    .filter(part => part && !part.toLowerCase().startsWith('n/a'))
                    .join(', ')}
                </span>
              )}
              {isCached && (
                <span style={{ color: 'var(--st-gold)', fontWeight: 600 }}>
                  Saved snapshot
                </span>
              )}
            </p>
          )}
        </div>
        <button
          onClick={() => loadDashboardData(true)}
          className="btn btn-secondary"
          style={{ width: 'auto', padding: '7px 14px', height: '36px', borderRadius: '999px', display: 'flex', alignItems: 'center', gap: '6px', fontSize: 'var(--text-sm)', flexShrink: 0 }}
          disabled={loading}
        >
          <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
          {loading ? STATUS_MESSAGES.refreshing : STATUS_MESSAGES.refresh}
        </button>
      </div>

      {error && !data && (
        <div className="settings-card" style={{
          border: '1px solid var(--st-gold-border)',
          backgroundColor: 'var(--st-panel)',
          padding: '26px 18px',
          borderRadius: 'var(--border-radius)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '12px',
          textAlign: 'center',
          margin: '12px 0'
        }}>
          <div style={{
            backgroundColor: 'var(--st-gold-bg)',
            color: 'var(--st-gold)',
            padding: '12px',
            borderRadius: '50%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}>
            <FileSpreadsheet size={28} />
          </div>
          <h3 style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--st-text)' }}>No Spreadsheet Found in Drive Folder</h3>
          <p style={{ fontSize: '0.84rem', color: 'var(--st-muted)', maxWidth: '440px', lineHeight: '1.5', margin: 0 }}>
            The Google Drive folder for <strong style={{ color: 'var(--st-gold)' }}>&ldquo;{activeProject?.name || 'this project'}&rdquo;</strong> does not contain a tracking spreadsheet.
          </p>
        </div>
      )}

      {error && data && (
        <div
          style={{
            backgroundColor: 'var(--st-panel-elevated)',
            border: '1px solid var(--st-gold-border)',
            borderRadius: '12px',
            padding: '10px 14px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            fontSize: '0.8rem',
            color: 'var(--st-text-secondary)',
            boxShadow: 'var(--shadow-sm)'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, flex: 1 }}>
            <AlertCircle size={15} style={{ color: 'var(--color-amber-400)', flexShrink: 0 }} />
            <span style={{ lineHeight: 1.4 }}>{error}</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
            {onRequestConnect && (
              <button
                type="button"
                onClick={() => onRequestConnect({ interactive: true })}
                className="btn btn-secondary"
                style={{
                  width: 'auto',
                  padding: '4px 10px',
                  fontSize: '0.72rem',
                  height: '28px',
                  borderColor: 'rgba(241, 215, 167, 0.4)',
                  color: 'var(--color-amber-400)',
                  backgroundColor: 'rgba(241, 215, 167, 0.08)',
                  whiteSpace: 'nowrap'
                }}
              >
                Reconnect Drive
              </button>
            )}
            <button
              type="button"
              onClick={() => setError(null)}
              style={{
                background: 'transparent',
                border: 'none',
                color: 'var(--color-zinc-400)',
                cursor: 'pointer',
                padding: '4px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: '4px'
              }}
              title="Dismiss alert"
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      {sheetWarnings.length > 0 && (
        <div style={{
          backgroundColor: 'rgba(241, 215, 167, 0.08)',
          border: '1px solid rgba(241, 215, 167, 0.3)',
          borderRadius: '10px',
          padding: '12px 14px',
          display: 'flex',
          flexDirection: 'column',
          gap: '6px'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--color-amber-400)', fontWeight: 700, fontSize: '0.82rem' }}>
            <AlertCircle size={16} />
            <span>Google Sheet Structure Audit Notice</span>
          </div>
          {sheetWarnings.map((warn, i) => (
            <p key={i} style={{ fontSize: '0.74rem', color: 'var(--color-zinc-300)', margin: 0, lineHeight: '1.4' }}>
              • {warn}
            </p>
          ))}
        </div>
      )}

      {loading && !data && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', padding: '40px 0', alignItems: 'center' }}>
          <div className="spinner" style={{ width: '28px', height: '28px', borderWidth: '3px' }}></div>
          <span style={{ fontSize: '0.85rem', color: 'var(--color-zinc-500)' }}>{STATUS_MESSAGES.loadingDashboard}</span>
        </div>
      )}

      {data && (
        <>
          <DashboardKpiCards projectInfo={data?.projectInfo || {}} />

          <DashboardTodayCheck
            data={data}
            history={history}
            drafts={drafts}
            projectName={activeProject?.name || ''}
            isCached={isCached}
            onAcceptHistorySheetEdit={onAcceptHistorySheetEdit}
            onRemoveHistoryEntry={onRemoveHistoryEntry}
          />

          <DashboardOverpaidNotice overpaidSubs={data?.projectInfo?.overpaidSubs} />

          <DashboardCostPerSqFt projectInfo={data?.projectInfo || {}} />

          <DashboardContractorSearch
            searchTerm={searchTerm}
            suggestions={suggestions}
            selectedSub={selectedSub}
            hasAnyContracts={hasAnyContracts}
            isV2Layout={isV2Layout}
            quoteFiles={quoteFiles}
            openPunchItems={selectedSubOpenPunchItems}
            onSearchTermChange={(value) => {
              setSearchTerm(value);
              setSelectedSub(null);
            }}
            onSelectSubcontractor={selectSubcontractor}
            onClearSelection={() => setSelectedSub(null)}
            onViewPhasePhotos={onViewPhasePhotos}
            onViewPunchList={onViewPunchList}
            onOpenReceiptPdf={onOpenReceiptPdf}
            onOpenQuoteModal={() => setQuoteModalState({ open: true, mode: 'new', contract: null })}
            onEditQuote={(contract) => setQuoteModalState({ open: true, mode: 'edit', contract })}
            onAddChangeOrder={(contract) => setQuoteModalState({ open: true, mode: 'change_order', contract })}
            onShowToast={onShowToast}
          />

          <DashboardTradeSections
            categories={data?.categories || []}
            subcontractors={data?.subcontractors || []}
            expandedCategories={expandedCategories}
            onToggleCategory={toggleCategory}
            onSelectSubcontractor={selectSubcontractor}
            onViewPhasePhotos={onViewPhasePhotos}
            onOpenReceiptPdf={onOpenReceiptPdf}
          />
        </>
      )}

      <DashboardQuoteModal
        isOpen={quoteModalState.open}
        mode={quoteModalState.mode}
        initialContract={quoteModalState.contract}
        onClose={() => setQuoteModalState({ open: false, mode: 'new', contract: null })}
        googleToken={googleToken}
        activeProject={activeProject}
        selectedFolder={selectedFolder}
        spreadsheetId={resolvedSpreadsheetId || activeProject?.spreadsheetId}
        existingContracts={data?.contracts || []}
        onSaved={() => loadDashboardData(false)}
        onSessionExpired={onSessionExpired}
        onShowToast={onShowToast}
      />
    </div>
  );
}
