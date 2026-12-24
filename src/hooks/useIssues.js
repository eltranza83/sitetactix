import { useState, useEffect, useRef } from 'react';
import { getStoredJson } from '../services/appStorage';
import {
  createSerialSyncRunner,
  filterRemainingOfflineQueue,
  loadIssuesVault,
  mergeActivityHistories,
  mergeIssues,
  removeLegacyCachedIssuePhotos,
  saveIssuesVault,
  uploadIssuePhoto,
  uploadIssueProofPhoto,
  uploadQueuedIssuePhotos
} from '../services/issuesDrive';
import { getDriveErrorMessage, isAuthError } from '../services/appErrors';
import { compressImage, fileToBase64 } from '../services/imageFiles';
import { pinCoordinate } from '../services/floorPlanPin';

const OFFLINE_QUEUE_KEY = 'jobscan_offline_issues_queue';
const CACHED_ISSUES_PREFIX = 'jobscan_cached_issues_';
const SESSION_EXPIRED_LOCAL_MSG = 'Google Drive session expired. Saved locally — tap Reconnect Drive to sync.';

function appendActivityHistoryEvent(history = [], newEvent) {
  const list = Array.isArray(history) ? history : [];
  const eventId = newEvent.id || `act_${newEvent.action}_${Date.now()}`;
  return mergeActivityHistories(list, [{ ...newEvent, id: eventId }]);
}

// Helper to convert Base64 to Blob (for uploading when going online)
export function useIssues({ googleToken, activeProject, onSessionExpired = null }) {
  const [issues, setIssues] = useState([]);
  const [contacts, setContacts] = useState({});
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);

  const projectId = activeProject?.id || 'default';
  const offlineQueueKey = `${OFFLINE_QUEUE_KEY}_${projectId}`;
  const cacheKey = `${CACHED_ISSUES_PREFIX}_${projectId}`;
  const contactsCacheKey = `jobscan_cached_contacts_${projectId}`;
  const currentProjectIdRef = useRef(projectId);
  currentProjectIdRef.current = projectId;
  const serialSyncRef = useRef(null);
  if (!serialSyncRef.current) {
    serialSyncRef.current = createSerialSyncRunner();
  }

  // Get local queue
  const getOfflineQueue = () => {
    try {
      return JSON.parse(localStorage.getItem(offlineQueueKey)) || [];
    } catch {
      return [];
    }
  };

  const issuesRef = useRef(issues);
  issuesRef.current = issues;

  // Changes the on-screen list (and its offline copy) from the latest list, never a stale one
  const updateLocalIssues = (change) => {
    const next = change(issuesRef.current);
    issuesRef.current = next;
    setIssues(next);
    try {
      localStorage.setItem(cacheKey, JSON.stringify(next));
    } catch (err) {
      console.warn('Could not cache punch list locally:', err);
    }
  };

  // Save local queue
  const saveOfflineQueue = (queue) => {
    try {
      localStorage.setItem(offlineQueueKey, JSON.stringify(queue));
    } catch (err) {
      console.error('Could not save offline punch queue:', err);
      setError('Phone storage is full. Connect to Google Drive and tap Sync so queued punch items can upload.');
    }
  };

  useEffect(() => {
    if (typeof localStorage !== 'undefined') {
      removeLegacyCachedIssuePhotos(localStorage);
    }
  }, []);

  // Load issues (either from Drive or local cache if offline)
  const loadIssues = async (forceSync = false) => {
    if (!googleToken || !activeProject?.folderId) {
      // Offline fallback: load from localStorage cache
      const cached = localStorage.getItem(cacheKey);
      if (cached) {
        try {
          setIssues(JSON.parse(cached));
        } catch {
          setIssues([]);
        }
      } else {
        setIssues([]);
      }
      const cachedContacts = localStorage.getItem(contactsCacheKey);
      if (cachedContacts) {
        try {
          setContacts(JSON.parse(cachedContacts));
        } catch {
          setContacts({});
        }
      } else {
        setContacts({});
      }
      setLoading(false);
      return;
    }

    const loadingFor = projectId;
    setLoading(true);
    setError(null);
    try {
      await serialSyncRef.current(async () => {
        const { issuesDataFileId: fileId, issues: remoteList, contacts: remoteContacts } = await loadIssuesVault(
          googleToken,
          activeProject.folderId
        );
        // Another project was opened while this one loaded: do not show its punch list there
        if (currentProjectIdRef.current !== loadingFor) return;
        setContacts(remoteContacts || {});
        localStorage.setItem(contactsCacheKey, JSON.stringify(remoteContacts || {}));

        const queue = getOfflineQueue();
        if (queue.length > 0 || forceSync) {
          // We have pending offline operations, trigger merge & upload
          await processAndSyncQueue(remoteList, fileId, remoteContacts || {});
        } else {
          setIssues(remoteList);
          localStorage.setItem(cacheKey, JSON.stringify(remoteList));
        }
      });
    } catch (err) {
      // Another project was opened meanwhile: its own load shows its own list
      if (currentProjectIdRef.current !== loadingFor) return;
      console.error(err);
      if (isAuthError(err)) {
        onSessionExpired?.({ interactive: false });
        setError(SESSION_EXPIRED_LOCAL_MSG);
      } else {
        setError(getDriveErrorMessage(err, 'load issues from Google Drive'));
      }
      // Fallback to cache on error
      const cached = getStoredJson(cacheKey, null);
      if (cached) setIssues(cached);
      const cachedContacts = getStoredJson(contactsCacheKey, null);
      if (cachedContacts) setContacts(cachedContacts);
    } finally {
      if (currentProjectIdRef.current === loadingFor) {
        setLoading(false);
      }
    }
  };

  // Sync effect on project/auth state changes
  useEffect(() => {
    loadIssues();
  }, [googleToken, activeProject?.id, activeProject?.folderId]);

  // Execute and upload the merged operations to Drive & Sheets
  const processAndSyncQueue = async (remoteList, fileId, updatedContacts = contacts) => {
    if (!googleToken || !activeProject?.folderId) return;

    const targetProjectId = projectId;
    const targetCacheKey = cacheKey;
    const targetFolderId = activeProject.folderId;

    setSyncing(true);
    setError(null);
    try {
      const queue = getOfflineQueue();
      // Always the file the caller just read from Drive (null: no punch list file yet, one is made)
      const currentFileId = fileId;

      // 1. Upload any pending offline defect or fix photos to Drive before merging
      await uploadQueuedIssuePhotos(googleToken, targetFolderId, queue, {
        onProgress: (updatedQueue) => saveOfflineQueue(updatedQueue)
      });

      // 2. Perform the merge
      const mergedList = mergeIssues(remoteList, queue);

      // 3. Save merged config back to Google Drive
      await saveIssuesVault(
        googleToken,
        targetFolderId,
        currentFileId,
        { issues: mergedList, contacts: updatedContacts }
      );

      // 5. Success! Remove synced operations from local queue, update states and cache
      saveOfflineQueue(filterRemainingOfflineQueue(getOfflineQueue(), queue));
      try {
        localStorage.setItem(targetCacheKey, JSON.stringify(mergedList));
      } catch (err) {
        console.warn('Could not cache merged punch list locally:', err);
      }
      if (currentProjectIdRef.current !== targetProjectId) return;
      setIssues(mergedList);
      setSuccess('Issues synchronized successfully!');
      setTimeout(() => setSuccess(null), 3000);
    } catch (err) {
      if (currentProjectIdRef.current !== targetProjectId) return;
      console.error(err);
      if (isAuthError(err)) {
        onSessionExpired?.({ interactive: false });
        setError(SESSION_EXPIRED_LOCAL_MSG);
      } else {
        setError(getDriveErrorMessage(err, 'sync offline issues to Google Drive'));
      }
    } finally {
      if (currentProjectIdRef.current === targetProjectId) {
        setSyncing(false);
      }
    }
  };

  // Add issue action
  const addIssue = async ({
    title,
    description,
    category,
    tradePhase,
    contractorName,
    phoneNumber,
    priority,
    dueDate = '',
    photoFile,
    floorPlanX = null,
    floorPlanY = null
  }) => {
    setError(null);
    const newId = `issue_${Date.now()}`;
    const timestamp = Date.now();

    let photoBase64 = null;
    let photoUrl = null;
    let photoFileId = null;

    // Save/update phone number in contacts registry
    let updatedContacts = { ...contacts };
    if (contractorName?.trim() && phoneNumber?.trim()) {
      updatedContacts[contractorName.trim()] = phoneNumber.trim();
      setContacts(updatedContacts);
      localStorage.setItem(contactsCacheKey, JSON.stringify(updatedContacts));
    }

    // Handle photo attachment
    if (photoFile) {
      const isOnline = !!(googleToken && activeProject?.folderId);
      if (isOnline) {
        setLoading(true);
        try {
          const uploadResult = await uploadIssuePhoto(googleToken, activeProject.folderId, photoFile);
          photoUrl = uploadResult.url;
          photoFileId = uploadResult.id;
        } catch (uploadErr) {
          console.error('Failed to upload photo immediately:', uploadErr);
          if (isAuthError(uploadErr)) {
            onSessionExpired?.({ interactive: false });
            setError(SESSION_EXPIRED_LOCAL_MSG);
          } else {
            setError('Failed to upload photo to Drive, queuing issue locally...');
          }
          // Fallback to offline mode for photo
          photoBase64 = await fileToBase64(photoFile);
        } finally {
          setLoading(false);
        }
      } else {
        // Offline: convert to base64 to store in queue
        photoBase64 = await fileToBase64(photoFile);
      }
    }

    const createdAtIso = new Date(timestamp).toISOString();
    const initialEvents = [
      {
        id: `act_created_${timestamp}`,
        action: 'created',
        timestamp: createdAtIso,
        actor: 'Builder',
        note: description ? `Initial defect logged: ${description}` : 'Initial defect logged'
      },
      contractorName?.trim() ? {
        id: `act_assigned_${timestamp}`,
        action: 'assigned',
        timestamp: createdAtIso,
        actor: 'Builder',
        details: `Assigned to ${contractorName.trim()}${dueDate ? ` (Due: ${dueDate})` : ''}`
      } : null
    ].filter(Boolean);

    const payload = {
      title,
      description,
      category,
      tradePhase: tradePhase || '',
      contractorName: contractorName || '',
      phoneNumber: phoneNumber || '',
      priority,
      status: 'open',
      dueDate: dueDate || '',
      activityHistory: initialEvents,
      photoBase64,
      photoUrl,
      photoFileId,
      proofPhotoBase64: null,
      proofPhotoUrl: null,
      proofPhotoFileId: null,
      proofNotes: '',
      proofSubmittedAt: null,
      verifiedAt: null,
      verifiedBy: null,
      reopenReason: '',
      reopenedAt: null,
      floorPlanX,
      floorPlanY
    };

    const newOp = {
      type: 'CREATE',
      id: newId,
      payload,
      timestamp
    };

    // Update queue
    const queue = [...getOfflineQueue(), newOp];
    saveOfflineQueue(queue);

    // Update local UI state immediately (optimistic update)
    const localNewIssue = {
      id: newId,
      ...payload,
      createdAt: new Date(timestamp).toISOString(),
      updatedAt: new Date(timestamp).toISOString(),
      deletedAt: null
    };
    updateLocalIssues(list => [...list, localNewIssue]);

    // Try to trigger online sync
    if (googleToken && activeProject?.folderId) {
      try {
        await serialSyncRef.current(async () => {
          // Save into the file just read (never one remembered from earlier, which may be another house's)
          const { issues: latestRemote, issuesDataFileId: latestFileId } = await loadIssuesVault(googleToken, activeProject.folderId);
          await processAndSyncQueue(latestRemote, latestFileId, updatedContacts);
        });
      } catch (syncErr) {
        if (isAuthError(syncErr)) {
          onSessionExpired?.({ interactive: false });
          setError(SESSION_EXPIRED_LOCAL_MSG);
        }
      }
    } else {
      setSuccess('Issue saved locally. Will sync when online.');
      setTimeout(() => setSuccess(null), 3000);
    }
  };

  // Update status action
  const updateIssue = async (id, updates) => {
    setError(null);
    const timestamp = Date.now();
    const existingIssue = issues.find(issue => issue.id === id);
    if (!existingIssue) return;

    let photoBase64 = existingIssue.photoBase64 || null;
    let photoUrl = existingIssue.photoUrl || null;
    let photoFileId = existingIssue.photoFileId || null;

    let updatedContacts = { ...contacts };
    if (updates.contractorName?.trim() && updates.phoneNumber?.trim()) {
      updatedContacts[updates.contractorName.trim()] = updates.phoneNumber.trim();
      setContacts(updatedContacts);
      localStorage.setItem(contactsCacheKey, JSON.stringify(updatedContacts));
    }

    if (updates.photoFile) {
      const isOnline = !!(googleToken && activeProject?.folderId);
      if (isOnline) {
        setLoading(true);
        try {
          const uploadResult = await uploadIssuePhoto(googleToken, activeProject.folderId, updates.photoFile);
          photoUrl = uploadResult.url;
          photoFileId = uploadResult.id;
          photoBase64 = null;
        } catch (uploadErr) {
          console.error('Failed to upload updated issue photo immediately:', uploadErr);
          if (isAuthError(uploadErr)) {
            onSessionExpired?.({ interactive: false });
            setError(SESSION_EXPIRED_LOCAL_MSG);
          } else {
            setError('Failed to upload photo to Drive, queuing issue update locally...');
          }
          photoBase64 = await fileToBase64(updates.photoFile);
        } finally {
          setLoading(false);
        }
      } else {
        photoBase64 = await fileToBase64(updates.photoFile);
      }
    }

    const payload = {
      title: updates.title !== undefined ? updates.title : existingIssue.title,
      description: updates.description !== undefined ? updates.description : existingIssue.description,
      category: updates.category !== undefined ? updates.category : existingIssue.category,
      tradePhase: updates.tradePhase !== undefined ? updates.tradePhase : (existingIssue.tradePhase || ''),
      contractorName: updates.contractorName !== undefined ? updates.contractorName : (existingIssue.contractorName || ''),
      phoneNumber: updates.phoneNumber !== undefined ? updates.phoneNumber : (existingIssue.phoneNumber || ''),
      priority: updates.priority !== undefined ? updates.priority : existingIssue.priority,
      status: updates.status !== undefined ? updates.status : existingIssue.status,
      dueDate: updates.dueDate !== undefined ? updates.dueDate : (existingIssue.dueDate || ''),
      photoBase64,
      photoUrl,
      photoFileId,
      proofPhotoBase64: updates.proofPhotoBase64 !== undefined ? updates.proofPhotoBase64 : (existingIssue.proofPhotoBase64 || null),
      proofPhotoUrl: updates.proofPhotoUrl !== undefined ? updates.proofPhotoUrl : (existingIssue.proofPhotoUrl || null),
      proofPhotoFileId: updates.proofPhotoFileId !== undefined ? updates.proofPhotoFileId : (existingIssue.proofPhotoFileId || null),
      proofNotes: updates.proofNotes !== undefined ? updates.proofNotes : (existingIssue.proofNotes || ''),
      proofSubmittedAt: updates.proofSubmittedAt !== undefined ? updates.proofSubmittedAt : (existingIssue.proofSubmittedAt || null),
      verifiedAt: updates.verifiedAt !== undefined ? updates.verifiedAt : (existingIssue.verifiedAt || null),
      verifiedBy: updates.verifiedBy !== undefined ? updates.verifiedBy : (existingIssue.verifiedBy || null),
      reopenReason: updates.reopenReason !== undefined ? updates.reopenReason : (existingIssue.reopenReason || ''),
      reopenedAt: updates.reopenedAt !== undefined ? updates.reopenedAt : (existingIssue.reopenedAt || null),
      activityHistory: updates.activityHistory !== undefined
        ? updates.activityHistory
        : (Array.isArray(existingIssue.activityHistory) ? existingIssue.activityHistory : []),
      floorPlanX: pinCoordinate(updates.floorPlanX) ?? existingIssue.floorPlanX,
      floorPlanY: pinCoordinate(updates.floorPlanY) ?? existingIssue.floorPlanY
    };

    const newOp = {
      type: 'UPDATE',
      id,
      payload,
      timestamp
    };

    const queue = [...getOfflineQueue(), newOp];
    saveOfflineQueue(queue);

    const applyChange = (list) => list.map(issue => {
      if (issue.id === id) {
        return {
          ...issue,
          ...payload,
          updatedAt: new Date(timestamp).toISOString()
        };
      }
      return issue;
    });
    updateLocalIssues(applyChange);

    if (googleToken && activeProject?.folderId) {
      try {
        await serialSyncRef.current(async () => {
          // Save into the file just read (never one remembered from earlier, which may be another house's)
          const { issues: latestRemote, issuesDataFileId: latestFileId } = await loadIssuesVault(googleToken, activeProject.folderId);
          await processAndSyncQueue(latestRemote, latestFileId, updatedContacts);
        });
      } catch (syncErr) {
        if (isAuthError(syncErr)) {
          onSessionExpired?.({ interactive: false });
          setError(SESSION_EXPIRED_LOCAL_MSG);
        }
      }
    } else {
      setSuccess('Issue updated locally. Will sync when online.');
      setTimeout(() => setSuccess(null), 3000);
    }
  };

  // Subcontractor / field mark fixed action (Recorded by Builder on behalf of sub)
  const markIssueFixed = async (id, { proofPhotoFile = null, proofNotes = '' } = {}) => {
    const existingIssue = issues.find(i => i.id === id);
    if (!existingIssue) return;

    let proofPhotoUrl = null;
    let proofPhotoFileId = null;
    let proofPhotoBase64 = null;

    if (proofPhotoFile) {
      const preparedProofFile = await compressImage(proofPhotoFile, 1200, 1200, 0.8);
      const isOnline = !!(googleToken && activeProject?.folderId);
      if (isOnline) {
        setLoading(true);
        try {
          const uploadResult = await uploadIssueProofPhoto(googleToken, activeProject.folderId, preparedProofFile);
          proofPhotoUrl = uploadResult.url;
          proofPhotoFileId = uploadResult.id;
        } catch (uploadErr) {
          console.error('Failed to upload proof photo immediately:', uploadErr);
          if (isAuthError(uploadErr)) {
            onSessionExpired?.({ interactive: false });
            setError(SESSION_EXPIRED_LOCAL_MSG);
          } else {
            setError('Failed to upload proof photo to Drive, saving locally...');
          }
          proofPhotoBase64 = await fileToBase64(preparedProofFile);
        } finally {
          setLoading(false);
        }
      } else {
        proofPhotoBase64 = await fileToBase64(preparedProofFile);
      }
    }

    const timestamp = Date.now();
    const subLabel = existingIssue.contractorName?.trim() || 'subcontractor';
    const proofEvent = {
      id: `act_proof_${timestamp}`,
      action: 'proof_submitted',
      timestamp: new Date(timestamp).toISOString(),
      actor: 'Builder',
      details: `Submitted on behalf of ${subLabel}`,
      note: proofNotes?.trim() || 'Resolution proof submitted'
    };

    const updatedHistory = appendActivityHistoryEvent(existingIssue.activityHistory, proofEvent);

    await updateIssue(id, {
      status: 'in_progress',
      proofPhotoUrl: proofPhotoUrl || existingIssue.proofPhotoUrl,
      proofPhotoFileId: proofPhotoFileId || existingIssue.proofPhotoFileId,
      proofPhotoBase64: proofPhotoBase64 || existingIssue.proofPhotoBase64,
      proofNotes: proofNotes?.trim() || existingIssue.proofNotes,
      proofSubmittedAt: new Date(timestamp).toISOString(),
      activityHistory: updatedHistory
    });
  };

  // Builder verification action (Requires photo proof OR explicit builder inspection record)
  const verifyIssue = async (id, { verifiedBy = 'Builder', inspectionNote = '' } = {}) => {
    const existingIssue = issues.find(i => i.id === id);
    if (!existingIssue) return;

    const hasPhotoProof = Boolean(existingIssue.proofPhotoUrl || existingIssue.proofPhotoBase64);
    if (!hasPhotoProof && !inspectionNote?.trim()) {
      throw new Error('Verification requires a resolution photo or an explicit builder inspection record.');
    }

    const timestamp = Date.now();
    const verifyEvent = {
      id: `act_verified_${timestamp}`,
      action: 'verified_closed',
      timestamp: new Date(timestamp).toISOString(),
      actor: verifiedBy || 'Builder',
      details: hasPhotoProof ? 'Resolution photo inspected and approved' : 'On-site visual inspection verified',
      note: inspectionNote?.trim() || 'Work verified and approved by Builder'
    };

    const updatedHistory = appendActivityHistoryEvent(existingIssue.activityHistory, verifyEvent);

    await updateIssue(id, {
      status: 'resolved',
      verifiedAt: new Date(timestamp).toISOString(),
      verifiedBy: verifiedBy || 'Builder',
      activityHistory: updatedHistory
    });
  };

  // Builder reject / reopen action (Requires mandatory feedback note)
  const reopenIssue = async (id, { reason = '' } = {}) => {
    const trimmedReason = reason?.trim();
    if (!trimmedReason) {
      throw new Error('Rejection requires an explanatory feedback note.');
    }

    const existingIssue = issues.find(i => i.id === id);
    if (!existingIssue) return;

    const timestamp = Date.now();
    const rejectEvent = {
      id: `act_rejected_${timestamp}`,
      action: 'rejected',
      timestamp: new Date(timestamp).toISOString(),
      actor: 'Builder',
      details: 'Fix rejected during inspection',
      note: trimmedReason
    };

    const updatedHistory = appendActivityHistoryEvent(existingIssue.activityHistory, rejectEvent);

    await updateIssue(id, {
      status: 'open',
      reopenReason: trimmedReason,
      reopenedAt: new Date(timestamp).toISOString(),
      activityHistory: updatedHistory
    });
  };

  // Soft delete action
  const softDeleteIssue = async (id) => {
    setError(null);
    const timestamp = Date.now();
    const newOp = {
      type: 'SOFT_DELETE',
      id,
      timestamp
    };

    // Update queue
    const queue = [...getOfflineQueue(), newOp];
    saveOfflineQueue(queue);

    // Optimistic local state update
    const applyChange = (list) => list.map(i => {
      if (i.id === id) {
        return {
          ...i,
          deletedAt: new Date(timestamp).toISOString(),
          updatedAt: new Date(timestamp).toISOString()
        };
      }
      return i;
    });
    updateLocalIssues(applyChange);

    // Try sync
    if (googleToken && activeProject?.folderId) {
      try {
        await serialSyncRef.current(async () => {
          // Save into the file just read (never one remembered from earlier, which may be another house's)
          const { issues: latestRemote, issuesDataFileId: latestFileId } = await loadIssuesVault(googleToken, activeProject.folderId);
          await processAndSyncQueue(latestRemote, latestFileId);
        });
      } catch (syncErr) {
        if (isAuthError(syncErr)) {
          onSessionExpired?.({ interactive: false });
          setError(SESSION_EXPIRED_LOCAL_MSG);
        }
      }
    }
  };

  // Manual trigger sync
  const triggerSync = async () => {
    await loadIssues(true);
  };

  return {
    issues,
    contacts,
    loading,
    syncing,
    error,
    success,
    clearError: () => setError(null),
    clearSuccess: () => setSuccess(null),
    addIssue,
    updateIssue,
    markIssueFixed,
    verifyIssue,
    reopenIssue,
    softDeleteIssue,
    triggerSync
  };
}
