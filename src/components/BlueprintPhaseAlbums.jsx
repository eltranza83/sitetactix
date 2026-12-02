import React from 'react';
import { ArrowLeft, Camera, ChevronDown, ChevronUp, Image, Loader2 } from 'lucide-react';
import { STATUS_MESSAGES } from '../services/appErrors';
import DrivePhoto from './DrivePhoto';

export function getPhaseReminderTip(phaseName = '') {
  const name = String(phaseName || '').toLowerCase();
  if (name.includes('foundation')) {
    return 'Remember to capture photos of the rebar grids and plumbing sleeves before concrete is poured!';
  }
  if (name.includes('framing')) {
    return 'Take photos of studs, headers, and load-bearing columns before closing them up!';
  }
  if (name.includes('plumbing')) {
    return 'Snap photos of PEX runs, drainage slopes, and supply lines behind the walls!';
  }
  if (name.includes('electrical')) {
    return 'Photograph junction boxes, conduit routes, and panel layouts before drywall hides them!';
  }
  if (name.includes('hvac')) {
    return 'Document duct paths, line sets, and boot locations for future reference!';
  }
  if (name.includes('insulation')) {
    return 'Verify and document full insulation coverage behind batts or spray foam!';
  }
  if (name.includes('tile')) {
    return 'Take pictures of water-proofing pans and mud beds before laying tile!';
  }
  return 'Ensure structural, layout, or utility work is fully photographed for reference!';
}

export default function BlueprintPhaseAlbums({
  activeAlbumPhase,
  albumFileInputRef,
  albumPhotos,
  expandedCategory,
  googleToken,
  loadingAlbumPhotos,
  onExpandCategory,
  onPhotoUpload,
  onSelectAlbumPhase,
  onSelectFullscreenPhoto,
  tradeSectionsConfig,
  uploadingAlbumPhoto
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', height: '100%' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', backgroundColor: 'var(--st-panel)', border: '1px solid var(--st-line)', boxShadow: 'var(--shadow-sm)', padding: '12px 15px', borderRadius: 'var(--border-radius-md)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <div style={{ width: '34px', height: '34px', borderRadius: '10px', backgroundColor: 'var(--st-gold-bg)', border: '1px solid var(--st-gold-border)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--st-gold)', flexShrink: 0 }}>
            <Camera size={16} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1px' }}>
            <span style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--st-text)' }}>Phase Photo Albums</span>
            <span style={{ fontSize: '0.70rem', color: 'var(--st-muted)' }}>Progress photos by trade phase</span>
          </div>
        </div>
      </div>

      {activeAlbumPhase ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', backgroundColor: 'var(--st-panel)', border: '1px solid var(--st-line)', boxShadow: 'var(--shadow-sm)', borderRadius: 'var(--border-radius)', padding: '16px', flex: 1, overflowY: 'auto' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--st-line)', paddingBottom: '10px' }}>
            <button
              onClick={() => onSelectAlbumPhase(null)}
              style={{ display: 'flex', alignItems: 'center', gap: '6px', background: 'transparent', border: 'none', color: 'var(--st-muted)', cursor: 'pointer', fontSize: '0.78rem', fontWeight: 600, padding: 0 }}
            >
              <ArrowLeft size={16} /> Back to Albums
            </button>
            <div style={{ textAlign: 'right' }}>
              <h4 style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--st-text)', margin: 0 }}>{activeAlbumPhase.phase}</h4>
              <span style={{ fontSize: '0.62rem', color: 'var(--color-zinc-500)', textTransform: 'uppercase' }}>
                {activeAlbumPhase.category.replace(/_/g, ' ')}
              </span>
            </div>
          </div>

          <div
            onClick={() => !uploadingAlbumPhoto && albumFileInputRef.current?.click()}
            style={{
              border: '1px dashed var(--color-zinc-700)',
              borderRadius: '8px',
              padding: '20px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              cursor: uploadingAlbumPhoto ? 'not-allowed' : 'pointer',
              backgroundColor: 'var(--color-zinc-950)',
              opacity: uploadingAlbumPhoto ? 0.7 : 1
            }}
          >
            {uploadingAlbumPhoto ? (
              <>
                <Loader2 className="animate-spin" size={16} style={{ color: 'var(--color-amber-500)' }} />
                <span style={{ fontSize: '0.78rem', color: 'var(--color-zinc-400)' }}>{STATUS_MESSAGES.uploadingToDrive}</span>
              </>
            ) : (
              <>
                <Camera size={16} style={{ color: 'var(--color-amber-500)' }} />
                <span style={{ fontSize: '0.78rem', color: 'var(--color-zinc-300)', fontWeight: 600 }}>Snap / Upload Phase Photo</span>
              </>
            )}
            <input
              type="file"
              ref={albumFileInputRef}
              onChange={onPhotoUpload}
              accept="image/*"
              capture="environment"
              style={{ display: 'none' }}
            />
          </div>

          {loadingAlbumPhotos ? (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '40px 0', gap: '8px' }}>
              <Loader2 className="animate-spin" size={24} style={{ color: 'var(--color-amber-500)' }} />
              <span style={{ fontSize: '0.78rem', color: 'var(--color-zinc-500)' }}>{STATUS_MESSAGES.loadingPhotos}</span>
            </div>
          ) : albumPhotos.length === 0 ? (
            <div style={{ padding: '40px 20px', textAlign: 'center', color: 'var(--color-zinc-500)', fontSize: '0.78rem' }}>
              <Image size={24} style={{ color: 'var(--color-zinc-700)', margin: '0 auto 8px' }} />
              No photos logged for this phase yet.
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
              {albumPhotos.map(photo => (
                <div
                  key={photo.id}
                  onClick={() => onSelectFullscreenPhoto(photo)}
                  style={{ position: 'relative', aspectRatio: '1', borderRadius: '6px', overflow: 'hidden', cursor: 'pointer', border: '1px solid var(--color-zinc-800)', backgroundColor: 'var(--color-zinc-950)' }}
                >
                  <DrivePhoto
                    googleToken={googleToken}
                    fileId={photo.id}
                    thumbnailLink={photo.thumbnailLink}
                    alt={photo.name}
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div style={{
          backgroundColor: 'var(--st-panel)',
          border: '1px solid var(--st-line)',
          borderRadius: 'var(--border-radius)',
          boxShadow: 'var(--shadow-sm)',
          overflow: 'hidden',
          flex: 1,
          overflowY: 'auto'
        }}>
          {Object.keys(tradeSectionsConfig).map((catKey, catIdx, arr) => {
            const config = tradeSectionsConfig[catKey];
            const isExpanded = expandedCategory === catKey;
            const isLastCat = catIdx === arr.length - 1;

            return (
              <div
                key={catKey}
                style={{
                  borderBottom: isLastCat ? 'none' : '1px solid var(--st-line)',
                  borderLeft: `3px solid ${config.color || 'var(--st-gold)'}`
                }}
              >
                <div
                  onClick={() => onExpandCategory(isExpanded ? null : catKey)}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '12px',
                    padding: '14px 16px',
                    cursor: 'pointer',
                    userSelect: 'none',
                    backgroundColor: isExpanded ? 'var(--st-gold-bg)' : 'transparent',
                    borderBottom: isExpanded ? '1px solid var(--st-line)' : 'none',
                    transition: 'background-color 150ms var(--ease-out)'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                    <span style={{
                      width: '8px',
                      height: '8px',
                      borderRadius: '50%',
                      backgroundColor: config.color || 'var(--st-gold)',
                      flexShrink: 0
                    }} />
                    <span style={{
                      fontSize: 'var(--text-body)',
                      fontWeight: 700,
                      color: 'var(--st-text)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap'
                    }}>
                      {config.label}
                    </span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                    <span className="tabular-nums" style={{ fontSize: 'var(--text-sm)', color: 'var(--st-muted)', fontWeight: 500 }}>
                      {config.phases.length} {config.phases.length === 1 ? 'phase' : 'phases'}
                    </span>
                    {isExpanded
                      ? <ChevronUp size={16} style={{ color: 'var(--st-gold)' }} />
                      : <ChevronDown size={16} style={{ color: 'var(--st-muted)' }} />}
                  </div>
                </div>

                {isExpanded && (
                  <div style={{ padding: '4px 16px 8px 26px', display: 'flex', flexDirection: 'column', backgroundColor: 'var(--st-surface-well)' }}>
                    {config.phases.map((phase, pIdx) => (
                      <div
                        key={phase}
                        onClick={() => onSelectAlbumPhase({ category: catKey, phase })}
                        className="project-profile-row"
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          padding: '11px 6px',
                          borderBottom: pIdx === config.phases.length - 1 ? 'none' : '1px solid var(--st-line-subtle)',
                          fontSize: 'var(--text-sm)',
                          cursor: 'pointer'
                        }}
                      >
                        <span style={{ fontWeight: 600, color: 'var(--st-text)' }}>{phase}</span>
                        <Camera size={15} style={{ color: 'var(--st-gold)', flexShrink: 0 }} />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
