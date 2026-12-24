import React, { useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useBlueprintPinboard } from '../hooks/useBlueprintPinboard';
import BlueprintAddPinModal from './BlueprintAddPinModal';
import BlueprintCanvasView from './BlueprintCanvasView';
import BlueprintFullscreenPhotoModal from './BlueprintFullscreenPhotoModal';
import BlueprintPhaseAlbums from './BlueprintPhaseAlbums';
import BlueprintSetupPrompt from './BlueprintSetupPrompt';
import { useIssues } from '../hooks/useIssues';
import DashboardPunchList from './DashboardPunchList';
import IssueFormModal from './IssueFormModal';
import ToastNotification from './ToastNotification';
import {
  getCachedDashboardSpreadsheetId,
  loadCachedDashboard,
  loadProjectDashboardFromFolder,
  persistDashboardCache,
  persistDashboardSpreadsheetId
} from '../services/dashboardDrive';
import { createAndShareIssuePacket } from '../services/issuePacketShare';
import { isPlaceholderProjectInfo } from '../services/projectInfoFormatter';
import { TRADE_SECTIONS_CONFIG } from '../services/editFormHelpers';

function BlueprintViewModeToggle({ viewMode, onSetViewMode, activeIssuesCount }) {
  return (
    <div
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '4px',
        backgroundColor: 'var(--st-bg-subtle)',
        padding: '4px',
        borderRadius: '999px',
        border: '1px solid var(--st-line)',
        overflowX: 'auto',
        alignSelf: 'flex-start',
        maxWidth: '100%'
      }}
    >
      <button
        type="button"
        onClick={() => onSetViewMode('blueprint')}
        style={{
          padding: '7px 14px',
          fontSize: 'var(--text-sm)',
          fontWeight: viewMode === 'blueprint' ? 700 : 600,
          borderRadius: '999px',
          border: 'none',
          backgroundColor: viewMode === 'blueprint' ? 'var(--st-panel-elevated)' : 'transparent',
          color: viewMode === 'blueprint' ? 'var(--st-text)' : 'var(--st-muted)',
          boxShadow: viewMode === 'blueprint' ? 'var(--shadow-sm)' : 'none',
          cursor: 'pointer',
          transition: 'background-color 150ms var(--ease-out), color 150ms var(--ease-out)',
          whiteSpace: 'nowrap'
        }}
      >
        Floor Plan View
      </button>
      <button
        type="button"
        onClick={() => onSetViewMode('albums')}
        style={{
          padding: '7px 14px',
          fontSize: 'var(--text-sm)',
          fontWeight: viewMode === 'albums' ? 700 : 600,
          borderRadius: '999px',
          border: 'none',
          backgroundColor: viewMode === 'albums' ? 'var(--st-panel-elevated)' : 'transparent',
          color: viewMode === 'albums' ? 'var(--st-text)' : 'var(--st-muted)',
          boxShadow: viewMode === 'albums' ? 'var(--shadow-sm)' : 'none',
          cursor: 'pointer',
          transition: 'background-color 150ms var(--ease-out), color 150ms var(--ease-out)',
          whiteSpace: 'nowrap'
        }}
      >
        Phase Albums
      </button>
      <button
        type="button"
        onClick={() => onSetViewMode('punch_list')}
        style={{
          padding: '7px 14px',
          fontSize: 'var(--text-sm)',
          fontWeight: viewMode === 'punch_list' ? 700 : 600,
          borderRadius: '999px',
          border: 'none',
          backgroundColor: viewMode === 'punch_list' ? 'var(--st-panel-elevated)' : 'transparent',
          color: viewMode === 'punch_list' ? 'var(--st-text)' : 'var(--st-muted)',
          boxShadow: viewMode === 'punch_list' ? 'var(--shadow-sm)' : 'none',
          cursor: 'pointer',
          transition: 'background-color 150ms var(--ease-out), color 150ms var(--ease-out)',
          display: 'flex',
          alignItems: 'center',
          gap: '6px',
          whiteSpace: 'nowrap'
        }}
      >
        <span>Punch List</span>
        {activeIssuesCount > 0 && (
          <span className="tabular-nums" style={{
            backgroundColor: 'var(--st-red)',
            color: '#ffffff',
            fontSize: '0.7rem',
            fontWeight: 700,
            borderRadius: '999px',
            padding: '1px 6px',
            lineHeight: 1.2
          }}>
            {activeIssuesCount}
          </span>
        )}
      </button>
    </div>
  );
}

function BlueprintLoadingState({ message }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '60px 20px', gap: '12px' }}>
      <Loader2 className="animate-spin" size={32} style={{ color: 'var(--color-amber-500)' }} />
      <span style={{ fontSize: '0.85rem', color: 'var(--color-zinc-400)' }}>{message}</span>
    </div>
  );
}

export default function BlueprintPinboard({
  googleToken,
  activeProject,
  selectedFolder,
  onSessionExpired,
  initialAlbumPhase = null,
  onConsumeInitialAlbumPhase = null,
  initialViewMode = null,
  onConsumeInitialViewMode = null
}) {
  const [isIssueAddMode, setIsIssueAddMode] = useState(false);
  const [pendingIssueLocation, setPendingIssueLocation] = useState(null);
  const [selectedIssueId, setSelectedIssueId] = useState(null);
  const [editingIssue, setEditingIssue] = useState(null);
  const [packetProjectInfo, setPacketProjectInfo] = useState(null);
  // Goes up each time fresh Sheet data is saved, so the sub list below is read again
  const [dashboardCacheVersion, setDashboardCacheVersion] = useState(0);

  const pinboard = useBlueprintPinboard({
    activeProject,
    googleToken,
    selectedFolder,
    tradeSectionsConfig: TRADE_SECTIONS_CONFIG,
    initialAlbumPhase,
    onConsumeInitialAlbumPhase,
    initialViewMode,
    onConsumeInitialViewMode
  });

  const issuesState = useIssues({ googleToken, activeProject, onSessionExpired });

  // Read subcontractor payee directory from cached dashboard data
  const cachedDashboard = useMemo(
    () => loadCachedDashboard(localStorage, activeProject?.id),
    [activeProject?.id, dashboardCacheVersion]
  );
  const subcontractors = cachedDashboard?.subcontractors || [];
  const cachedProjectInfo = isPlaceholderProjectInfo(cachedDashboard?.projectInfo)
    ? null
    : cachedDashboard?.projectInfo;
  const formProjectInfo = packetProjectInfo || cachedProjectInfo || null;
  const selectedIssue = issuesState.issues.find(issue => issue.id === selectedIssueId && !issue.deletedAt) || null;

  const handleToggleIssueAddMode = () => {
    setIsIssueAddMode(prev => !prev);
    setSelectedIssueId(null);
    if (pinboard.isAddMode) {
      pinboard.handleToggleAddMode();
    }
  };

  const handleToggleBlueprintAddMode = () => {
    setIsIssueAddMode(false);
    setSelectedIssueId(null);
    pinboard.handleToggleAddMode();
  };

  const handleFloorPlanClick = (e) => {
    if (isIssueAddMode) {
      const rect = e.target.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / rect.width) * 100;
      const y = ((e.clientY - rect.top) / rect.height) * 100;
      setPendingIssueLocation({ x: parseFloat(x.toFixed(2)), y: parseFloat(y.toFixed(2)) });
      setIsIssueAddMode(false);
      return;
    }

    pinboard.handleCanvasClick(e);
  };

  const handleSaveLocatedIssue = async (data) => {
    await issuesState.addIssue(data);
    setPendingIssueLocation(null);
  };

  const handleSaveIssueEdit = async (data) => {
    if (!editingIssue) return;
    await issuesState.updateIssue(editingIssue.id, data);
    setEditingIssue(null);
  };

  useEffect(() => {
    setPacketProjectInfo(null);
  }, [activeProject?.id, selectedFolder?.id]);

  const loadPacketProjectInfo = async ({ forceRefresh = false } = {}) => {
    if (!forceRefresh && packetProjectInfo && !isPlaceholderProjectInfo(packetProjectInfo)) {
      return packetProjectInfo;
    }

    if (!forceRefresh && cachedProjectInfo) {
      setPacketProjectInfo(cachedProjectInfo);
      return cachedProjectInfo;
    }

    const projectFolderId = selectedFolder?.id || activeProject?.folderId;
    if (!googleToken || !projectFolderId) {
      return null;
    }

    const cachedSpreadsheetId = activeProject.spreadsheetId || getCachedDashboardSpreadsheetId(localStorage, activeProject.id);
    const { spreadsheetId, data } = await loadProjectDashboardFromFolder({
      accessToken: googleToken,
      projectFolderId,
      // A linked Sheet is always used; otherwise a refresh searches the folder again
      cachedSpreadsheetId: forceRefresh || isPlaceholderProjectInfo(cachedDashboard?.projectInfo)
        ? (activeProject.spreadsheetId || null)
        : cachedSpreadsheetId
    });

    if (spreadsheetId !== cachedSpreadsheetId) {
      persistDashboardSpreadsheetId(localStorage, activeProject.id, spreadsheetId);
    }
    persistDashboardCache(localStorage, activeProject.id, data);
    setDashboardCacheVersion(version => version + 1);
    setPacketProjectInfo(data?.projectInfo || null);

    return data?.projectInfo || null;
  };

  useEffect(() => {
    let cancelled = false;

    const loadFormProjectInfo = async () => {
      if (cachedProjectInfo) {
        setPacketProjectInfo(cachedProjectInfo);
        return;
      }

      if (packetProjectInfo || !googleToken || !(selectedFolder?.id || activeProject?.folderId)) {
        return;
      }

      try {
        const info = await loadPacketProjectInfo({ forceRefresh: true });
        if (!cancelled) {
          setPacketProjectInfo(info);
        }
      } catch (err) {
        console.warn('Failed to load project info for issue form:', err);
      }
    };

    loadFormProjectInfo();

    return () => {
      cancelled = true;
    };
  }, [activeProject?.id, activeProject?.folderId, selectedFolder?.id, googleToken, cachedProjectInfo, packetProjectInfo]);

  const handleSendIssuePacket = async (issue, { language = 'en' } = {}) => {
    const projectInfo = await loadPacketProjectInfo();

    await createAndShareIssuePacket({
      issue,
      googleToken,
      floorPlanImageSrc: pinboard.imageSrc,
      projectName: activeProject?.name,
      subdivision: activeProject?.subdivision,
      selectedFolderName: selectedFolder?.name,
      projectInfo,
      language
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', height: '100%' }}>
      <ToastNotification
        message={pinboard.success || pinboard.error}
        type={pinboard.success ? 'success' : 'error'}
        onClose={() => {
          pinboard.clearSuccess?.();
          pinboard.clearError?.();
        }}
      />

      {!pinboard.loading && (
        <BlueprintViewModeToggle
          viewMode={pinboard.viewMode}
          onSetViewMode={pinboard.setViewMode}
          activeIssuesCount={issuesState.issues.filter(i => !i.deletedAt && i.status !== 'resolved').length}
        />
      )}

      {pinboard.loading ? (
        <BlueprintLoadingState message={pinboard.statusMessages.loadingBlueprint} />
      ) : pinboard.viewMode === 'punch_list' ? (
        <DashboardPunchList
          issuesState={issuesState}
          googleToken={googleToken}
          activeProject={activeProject}
          subcontractors={subcontractors}
          projectInfo={formProjectInfo}
          selectedFolderName={selectedFolder?.name}
          onSendIssuePacket={handleSendIssuePacket}
        />
      ) : pinboard.viewMode === 'albums' ? (
        <BlueprintPhaseAlbums
          activeAlbumPhase={pinboard.activeAlbumPhase}
          albumFileInputRef={pinboard.albumFileInputRef}
          albumPhotos={pinboard.albumPhotos}
          expandedCategory={pinboard.expandedCategory}
          googleToken={googleToken}
          loadingAlbumPhotos={pinboard.loadingAlbumPhotos}
          onExpandCategory={pinboard.setExpandedCategory}
          onPhotoUpload={pinboard.handleUploadAlbumPhoto}
          onSelectAlbumPhase={pinboard.setActiveAlbumPhase}
          onSelectFullscreenPhoto={pinboard.setFullscreenAlbumPhoto}
          tradeSectionsConfig={TRADE_SECTIONS_CONFIG}
          uploadingAlbumPhoto={pinboard.uploadingAlbumPhoto}
        />
      ) : !googleToken || !selectedFolder?.id ? (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px', padding: '36px 20px', border: '1px dashed var(--color-zinc-800)', borderRadius: '12px', backgroundColor: 'var(--color-zinc-900)', textAlign: 'center' }}>
          <h3 style={{ fontSize: '1rem', fontWeight: 700, margin: 0 }}>
            {!googleToken ? 'Google Drive Disconnected' : 'No Project Folder Linked'}
          </h3>
          <p style={{ fontSize: '0.82rem', color: 'var(--color-zinc-400)', maxWidth: '300px', margin: 0, lineHeight: 1.45 }}>
            {!googleToken
              ? 'Reconnect your Google account in Settings to load the floor plan and pins. You can still use the Punch List tab offline.'
              : 'Link a Google Drive folder to this project in Settings to load the floor plan and pins.'}
          </p>
        </div>
      ) : !pinboard.imageSrc ? (
        <BlueprintSetupPrompt
          blueprintInputRef={pinboard.blueprintInputRef}
          onUploadBlueprint={pinboard.handleUploadBlueprint}
        />
      ) : (
        <BlueprintCanvasView
          imageContainerRef={pinboard.imageContainerRef}
          imageSrc={pinboard.imageSrc}
          isAddMode={pinboard.isAddMode}
          isIssueAddMode={isIssueAddMode}
          issues={issuesState.issues}
          onCanvasClick={handleFloorPlanClick}
          onDeletePin={pinboard.handleDeletePin}
          onDeleteIssue={issuesState.softDeleteIssue}
          onEditIssue={setEditingIssue}
          onEditPin={pinboard.handleEditPin}
          onOpenPhoto={pinboard.setFullscreenAlbumPhoto}
          onSendIssuePacket={handleSendIssuePacket}
          onResetBlueprint={pinboard.handleResetBlueprint}
          onSelectIssue={(issue) => setSelectedIssueId(issue?.id || null)}
          onSelectPin={pinboard.handleSelectPin}
          onSetZoomScale={pinboard.setZoomScale}
          onToggleIssueAddMode={handleToggleIssueAddMode}
          onToggleAddMode={handleToggleBlueprintAddMode}
          onMarkIssueFixed={issuesState.markIssueFixed}
          onVerifyIssue={issuesState.verifyIssue}
          onReopenIssue={issuesState.reopenIssue}
          googleToken={googleToken}
          pins={pinboard.pins}
          selectedIssue={selectedIssue}
          selectedPin={pinboard.selectedPin}
          tradeSectionsConfig={TRADE_SECTIONS_CONFIG}
          zoomScale={pinboard.zoomScale}
        />
      )}


      <BlueprintAddPinModal
        isOpen={pinboard.showAddForm}
        formData={pinboard.formData}
        tradeSectionsConfig={TRADE_SECTIONS_CONFIG}
        photoPreviews={pinboard.photoPreviews}
        savingPin={pinboard.savingPin}
        error={pinboard.error}
        fileInputRef={pinboard.fileInputRef}
        isEditing={Boolean(pinboard.editingPin)}
        onCategoryChange={pinboard.handleCategoryChange}
        onFormDataChange={pinboard.setFormData}
        onPhotoSelect={pinboard.handlePhotoSelect}
        onCancel={() => pinboard.setShowAddForm(false)}
        onSave={pinboard.handleSavePin}
      />
      <BlueprintFullscreenPhotoModal
        photo={pinboard.fullscreenAlbumPhoto}
        googleToken={googleToken}
        onClose={() => pinboard.setFullscreenAlbumPhoto(null)}
      />
      {pendingIssueLocation && (
        <IssueFormModal
          issues={issuesState.issues}
          contacts={issuesState.contacts || {}}
          subcontractors={subcontractors}
          initialFloorLocation={pendingIssueLocation}
          projectInfo={formProjectInfo}
          projectName={activeProject?.name}
          subdivision={activeProject?.subdivision}
          selectedFolderName={selectedFolder?.name}
          googleToken={googleToken}
          onSave={handleSaveLocatedIssue}
          onClose={() => setPendingIssueLocation(null)}
        />
      )}
      {editingIssue && (
        <IssueFormModal
          issues={issuesState.issues}
          contacts={issuesState.contacts || {}}
          subcontractors={subcontractors}
          editingIssue={editingIssue}
          projectInfo={formProjectInfo}
          projectName={activeProject?.name}
          subdivision={activeProject?.subdivision}
          selectedFolderName={selectedFolder?.name}
          googleToken={googleToken}
          onSave={handleSaveIssueEdit}
          onClose={() => setEditingIssue(null)}
        />
      )}
    </div>
  );
}
