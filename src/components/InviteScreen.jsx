import React, { useState, useEffect } from 'react';
import { CheckCircle, ShieldAlert, LogIn } from 'lucide-react';
import { doc, runTransaction, getDoc } from 'firebase/firestore/lite';
import { getFirebaseDb, getFirebaseAuthInstance } from '../services/firebase';
import { APP_STORAGE_KEYS, setStoredBoolean } from '../services/appStorage';
import { buildUserAccessRecord, getUserAccessDocId } from '../services/inviteAccess';
import { isBuiltInAdmin } from '../config/appConfig';

export default function InviteScreen({ onUnlocked, googleUser, authError, signingIn, onGoogleSignIn, onSignOut }) {
  const [inviteCode, setInviteCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);

  const [checkingAuth, setCheckingAuth] = useState(false);

  const db = getFirebaseDb();

  // Read URL query parameter for invite code on mount
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const codeParam = params.get('code');
    if (codeParam) {
      setInviteCode(codeParam.toUpperCase());
    }
  }, []);

  // Check Firestore if Google User is already authorized
  useEffect(() => {
    const checkAuth = async () => {
      const auth = getFirebaseAuthInstance();
      const resolvedEmail = googleUser?.email || auth?.currentUser?.email;
      if (!resolvedEmail) return;

      if (isBuiltInAdmin(resolvedEmail)) {
        onUnlocked(resolvedEmail);
        return;
      }
      
      setCheckingAuth(true);
      setError(null);
      
      const db = getFirebaseDb();
      if (!db) {
        setCheckingAuth(false);
        return;
      }
      
      try {
        const emailClean = resolvedEmail.toLowerCase();
        const adminSnap = await getDoc(doc(db, 'admins', emailClean));
        if (adminSnap.exists()) {
          onUnlocked(resolvedEmail);
          return;
        }

        const accessUser = googleUser || (auth?.currentUser ? { email: resolvedEmail, firebaseUid: auth.currentUser.uid } : null);
        const accessDocId = accessUser ? getUserAccessDocId(accessUser) : null;
        if (accessDocId) {
          const accessSnap = await getDoc(doc(db, 'user_access', accessDocId));
          if (accessSnap.exists()) {
            onUnlocked(resolvedEmail);
            return;
          }
        }

      } catch (err) {
        console.error('Failed to verify user authorization:', err);
        if (err?.code === 'permission-denied') {
          setError('Database security rules are not active yet, or this account is not listed as an admin.');
        } else {
          setError('Failed to check database authorization. Please try again.');
        }
      } finally {
        setCheckingAuth(false);
      }
    };

    checkAuth();
  }, [googleUser]);

  const handleVerify = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!db) {
      setError('Database connection is not configured yet. Please configure Firebase settings.');
      return;
    }

    if (!googleUser || !googleUser.email) {
      setError('You must sign in with your Google account first.');
      return;
    }

    if (!googleUser.firebaseUid) {
      setError('Firebase account session is not ready. Please sign out and sign in again.');
      return;
    }

    if (!inviteCode.trim()) {
      setError('Please enter a valid Invite Code.');
      return;
    }

    setLoading(true);
    try {
      const codeId = inviteCode.trim().toUpperCase();
      const docRef = doc(db, 'invites', codeId);

      await runTransaction(db, async (transaction) => {
        const inviteDoc = await transaction.get(docRef);
        if (!inviteDoc.exists()) {
          throw new Error('This invite code does not exist. Check spelling and try again.');
        }

        const data = inviteDoc.data();
        if (data.used) {
          throw new Error('This invite code has already been used.');
        }

        // Atomically mark code as claimed
        transaction.update(docRef, {
          used: true,
          usedAt: new Date(),
          claimedByUid: googleUser.firebaseUid,
          claimedByEmail: googleUser.email.toLowerCase()
        });
        transaction.set(
          doc(db, 'user_access', googleUser.firebaseUid),
          buildUserAccessRecord(googleUser, codeId)
        );
      });

      setStoredBoolean(APP_STORAGE_KEYS.invited, true);
      setSuccess('Access activated successfully! Launching scanner...');
      
      setTimeout(() => {
        onUnlocked(googleUser.email);
      }, 1500);

    } catch (err) {
      console.error(err);
      if (err?.code === 'permission-denied') {
        setError('This invite code is unavailable or has already been used.');
      } else {
        setError(err.message || 'Verification failed. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{
      minHeight: '100vh',
      backgroundColor: 'var(--st-bg)',
      backgroundImage: 'var(--st-bg-glow)',
      color: 'var(--st-text)',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '20px',
      fontFamily: 'var(--font-sans)'
    }}>
      <div style={{
        width: '100%',
        maxWidth: '410px',
        backgroundColor: 'var(--st-panel)',
        border: '1px solid var(--st-line)',
        borderRadius: 'var(--border-radius-lg)',
        padding: '32px 26px',
        boxShadow: 'var(--shadow-lg)',
        display: 'flex',
        flexDirection: 'column',
        gap: '20px'
      }}>
        {/* Header Logo */}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px', textAlign: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '6px' }}>
            <h1 className="font-editorial" style={{ 
              fontSize: '2.45rem', 
              letterSpacing: '-0.01em',
              color: 'var(--st-text)',
              margin: 0,
              lineHeight: 1
            }}>
              SiteT<span style={{ color: 'var(--st-gold)' }}>A</span>ct<span style={{ color: 'var(--st-gold)' }}>I</span>x
            </h1>
            <span style={{ 
              fontSize: '0.88rem', 
              fontWeight: 600, 
              color: 'var(--st-gold)', 
              fontStyle: 'italic'
            }}>
              by
            </span>
          </div>

          <div style={{ fontSize: '0.78rem', fontWeight: 800, letterSpacing: '0.26em', textTransform: 'uppercase', color: 'var(--st-text-secondary)', marginTop: '4px' }}>
            ADEPEC HOMES
          </div>
          <span style={{ fontSize: '0.82rem', color: 'var(--st-muted)', marginTop: '4px', fontWeight: 500 }}>
            Jobsite Intelligence &amp; Field Operations
          </span>
        </div>

        {(error || authError) && (
          <div className="inline-alert alert-error">
            <ShieldAlert size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
            <span>{error || authError}</span>
          </div>
        )}

        {success && (
          <div className="inline-alert alert-success">
            <CheckCircle size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
            <span>{success}</span>
          </div>
        )}

        {checkingAuth ? (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px', padding: '20px 0' }}>
              <div className="spinner" style={{ width: '28px', height: '28px', borderWidth: '3px', margin: '0 auto' }}></div>
              <span style={{ fontSize: '0.85rem', color: 'var(--color-zinc-400)' }}>Checking account authorization...</span>
            </div>
          ) : !googleUser ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', padding: '10px 0' }}>
              <p style={{ fontSize: '0.82rem', color: 'var(--color-zinc-400)', textAlign: 'center', lineHeight: '1.5', marginBottom: '8px' }}>
                Please sign in with your Google account first to verify your scanner invitation status.
              </p>
              <button 
                type="button" 
                onClick={onGoogleSignIn} 
                className="btn btn-primary" 
                style={{ fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', width: '100%' }}
                disabled={signingIn}
              >
                <LogIn size={18} /> {signingIn ? 'Signing in...' : 'Sign In with Google'}
              </button>
            </div>
          ) : (
            <form onSubmit={handleVerify} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{ 
                fontSize: '0.8rem', 
                backgroundColor: 'rgba(241, 215, 167, 0.05)',
                border: '1px solid rgba(241, 215, 167, 0.15)',
                borderRadius: '8px', 
                padding: '10px 12px',
                color: 'var(--color-zinc-300)',
                lineHeight: '1.4'
              }}>
                Signed in as <strong style={{ color: 'var(--color-amber-400)' }}>{googleUser.email}</strong>. 
                Enter your invite code below to unlock scanner access for this account.
              </div>

              {/* Invite Code */}
              <div className="form-group">
                <label className="form-label" htmlFor="invite-code">Invite Code</label>
                <input 
                  type="text" 
                  id="invite-code" 
                  className="form-input" 
                  value={inviteCode} 
                  onChange={(e) => setInviteCode(e.target.value)} 
                  placeholder="e.g. ADPC-XXXX-XXXX" 
                  style={{ textTransform: 'uppercase', textAlign: 'center', letterSpacing: '2px', fontWeight: 700 }}
                  disabled={loading}
                />
              </div>

              <button 
                type="submit" 
                className="btn btn-primary" 
                style={{ marginTop: '6px' }}
                disabled={loading}
              >
                {loading ? 'Activating Access...' : 'Activate Access'}
              </button>

              <button 
                type="button" 
                onClick={onSignOut}
                className="btn btn-secondary"
                style={{ fontSize: '0.78rem', padding: '6px 12px', marginTop: '4px', borderColor: 'var(--color-zinc-800)', color: 'var(--color-zinc-400)', width: '100%' }}
                disabled={loading}
              >
                Sign Out / Use Different Account
              </button>
            </form>
          )}
      </div>
    </div>
  );
}
