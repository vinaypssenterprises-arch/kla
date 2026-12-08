import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  ArrowLeft, Pencil, Trash2, Landmark, Gavel, Scale, Users, Calendar, UserCheck, BookOpen, FileDown
} from 'lucide-react';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import { useToast } from '../components/ui/ToastProvider';
import { apiFetch } from '../lib/api';
import { exportCourtCaseToPdf } from '../lib/exports';
import AgoStayTable from '../components/courtCases/AgoStayTable';
import {
  STATUS_META, PENDING, caseStaySummary, stayCoverageLabel, petitionStatus, petitionLabel, petitionersOf,
  daysBetween, formatDuration, formatCaseDate, judgementDateLabel
} from '../lib/courtCases';

const formatDateTime = (d) =>
  d ? new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';

function Item({ label, children, mono, fullWidth, className = '' }) {
  return (
    <div className={`${fullWidth ? 'col-span-full' : ''} ${className}`}>
      <div className="text-[11px] uppercase tracking-[0.08em] font-bold text-ink-text-soft">{label}</div>
      <div className={`text-ink-text mt-0.5 text-[14px] font-semibold ${mono ? 'font-mono font-bold' : ''}`}>
        {children || <span className="text-ink-text-faint font-normal">—</span>}
      </div>
    </div>
  );
}

function Section({ numeral, title, subtitle, icon: Icon, children }) {
  return (
    <div className="bg-[#FFFDF7] border border-rule rounded-m p-6 lg:p-7 shadow-soft w-full">
      <div className="flex items-start gap-3 mb-5">
        {Icon && (
          <div className="w-8 h-8 rounded-lg bg-[#E8EEF9] border border-[#CBD8EF] flex items-center justify-center text-[#000E89] flex-shrink-0 mt-0.5 shadow-2xs">
            <Icon className="w-4 h-4" />
          </div>
        )}
        <div>
          <h4 className="text-[16.5px] text-ink-text font-serif font-semibold flex items-baseline gap-2">
            <span className="font-mono text-[13px] text-brass font-semibold">{numeral}.</span> {title}
          </h4>
          {subtitle && <p className="text-[12.5px] text-ink-text-faint mt-0.5">{subtitle}</p>}
        </div>
      </div>
      {children}
    </div>
  );
}

export default function CourtCaseDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { showError, showSuccess } = useToast();
  const [courtCase, setCourtCase] = useState(null);
  const [loading, setLoading] = useState(true);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    apiFetch(`/court-cases/${id}`)
      .then(res => (res.ok ? res.json() : null))
      .then(setCourtCase)
      .catch(() => setCourtCase(null))
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) return <div className="min-h-[300px] flex items-center justify-center text-ink-text-soft">Loading court case...</div>;
  if (!courtCase) return <div className="min-h-[300px] flex items-center justify-center text-ink-text-soft">Court case not found.</div>;

  const c = courtCase;
  // A case can have several High Court petitions; each AGO's position follows from theirs
  const stay = caseStaySummary(c);
  const petitions = stay.petitions;
  const isStayCase = petitions.length > 0;
  const coverage = stayCoverageLabel(stay);
  const benches = [...new Set(petitions.map(p => p.hcBench).filter(Boolean))];
  const canEdit = localStorage.getItem('role') === 'admin' || c.createdById === localStorage.getItem('userId');

  const showCourtDetails = c.caseStage === 'PT' || !!(c.courtName || c.sppName || c.ccNo);

  const numerals = ['I', 'II', 'III', 'IV'];
  let nIdx = 1;
  const courtNumeral = showCourtDetails ? numerals[nIdx++] : null;
  const hcNumeral = isStayCase ? numerals[nIdx++] : null;
  const auditNumeral = numerals[nIdx++];

  const handleDelete = async () => {
    setDeleting(true);
    try {
      const res = await apiFetch(`/court-cases/${c.id}`, { method: 'DELETE' });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Failed to delete court case');
      }
      showSuccess('Court case deleted.');
      navigate('/court-cases');
    } catch (err) {
      showError(err.message);
      setDeleting(false);
      setConfirmDelete(false);
    }
  };

  return (
    <div>
      {/* Top Header */}
      <div className="flex items-center justify-between mb-6 flex-wrap gap-4">
        <div>
          <button
            type="button"
            onClick={() => navigate('/court-cases')}
            className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-ink-text-soft hover:text-ink-text mb-2 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" /> Back to Case Details
          </button>
          <div className="flex items-center gap-3 flex-wrap">
            <h2 className="text-[23px] font-serif font-bold text-ink-text">
              Cr. No. {c.crimeNo}
            </h2>
            {c.caseStage && (
              <span className="px-2.5 py-0.5 rounded-full text-[12px] font-bold bg-[#E8EEF9] text-[#000E89] border border-[#CBD8EF]">
                {c.caseStage}
              </span>
            )}
            {stay.overall && (
              <span className={`stamp ${STATUS_META[stay.overall].stamp}`}>
                {petitions.length === 1
                  ? (petitions[0].hcCourtOrders || petitions[0].hcStayType || STATUS_META[stay.overall].label)
                  : `${petitions.length} Petitions · ${STATUS_META[stay.overall].label}`}
              </span>
            )}
            {coverage && (
              <span className="px-2.5 py-0.5 rounded-full text-[12px] font-bold bg-[#FEF6E7] text-[#9A6700] border border-[#F2C94C]">
                {coverage}
              </span>
            )}
          </div>
          <p className="text-[13.5px] text-ink-text-soft mt-1">
            {c.district?.name}
            {c.caseType && <> · <span className="font-semibold">{c.caseType}</span></>}
            {c.courtName && <> · {c.courtName}</>}
            {benches.length > 0 && <> · High Court {benches.join(', ')} Bench</>}
          </p>
        </div>
        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            className="btn btn-secondary !border-emerald-300 !text-emerald-700 hover:!bg-emerald-600 hover:!text-white"
            title="Download a PDF summary of this case"
            onClick={async () => {
              try {
                showSuccess(`Downloading summary for ${c.crimeNo}…`);
                await exportCourtCaseToPdf(c);
              } catch (err) {
                console.error('Summary PDF failed', err);
                showError('Failed to create the summary PDF.');
              }
            }}
          >
            <FileDown className="w-[15px] h-[15px]" /> Summary PDF
          </button>
          {canEdit && (
            <>
              <button
                type="button"
                className="btn btn-secondary hover:!text-brick"
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 className="w-[15px] h-[15px]" /> Delete Case
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => navigate(`/court-cases/${c.id}/edit`)}
              >
                <Pencil className="w-[15px] h-[15px]" /> Edit Case
              </button>
            </>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-6 w-full">
        {/* SECTION I: Case & FIR Details */}
        <Section numeral="I" title="Case & FIR Details" icon={Landmark}>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-5 gap-y-4">
            <Item label="District">{c.district?.name}</Item>
            <Item label="Cr. No." mono>{c.crimeNo}</Item>
            <Item label="Complainant Name">{c.complainantName}</Item>
            <Item label="Date of Registration FIR">{formatCaseDate(c.firRegDate)}</Item>
            <Item label="Type of Case">{c.caseType}</Item>
            <Item label="IO / Holding IO (Officer Name)">{c.ioName}</Item>
            <Item label="IO / Holding IO (Officer Rank)">{c.ioDesignation}</Item>
            <Item label="Stage of the Case">
              {c.caseStage ? (
                <span className="font-bold text-[#000E89]">{c.caseStage}</span>
              ) : null}
            </Item>
          </div>

          {/* Sub-block A: Act & Section Details */}
          <div className="mt-8 pt-6 border-t border-[#E8DFC9]">
            <h5 className="text-[14px] font-serif font-bold text-ink-text mb-3 flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-[#000E89]" /> Act & Section Details
            </h5>
            {(c.actSections && c.actSections.length > 0) || c.act || c.section || c.sectionOfLaw ? (
              <div className="overflow-x-auto rounded-xl border border-rule/70 shadow-2xs">
                <table className="w-full border-collapse bg-white table-fixed">
                  <thead>
                    <tr className="bg-[#F8F5EE] border-b border-[#E3DAC4]">
                      <th className="py-2.5 px-3 text-left text-[11px] font-bold uppercase tracking-wider text-ink-text-soft w-12 text-center">
                        #
                      </th>
                      <th className="py-2.5 px-3 text-left text-[11px] font-bold uppercase tracking-wider text-ink-text-soft w-[55%]">
                        Act
                      </th>
                      <th className="py-2.5 px-3 text-left text-[11px] font-bold uppercase tracking-wider text-ink-text-soft w-[40%]">
                        Section
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFEAD9]">
                    {(c.actSections && c.actSections.length > 0) ? (
                      c.actSections.map((item, idx) => (
                        <tr key={item.id || idx} className="hover:bg-[#F9F6EE]/60 transition-colors">
                          <td className="py-2.5 px-3 text-[12px] font-mono text-ink-text-faint text-center">
                            {idx + 1}
                          </td>
                          <td className="py-2.5 px-3 text-[13px] font-semibold text-ink-text">
                            {item.act || '—'}
                          </td>
                          <td className="py-2.5 px-3 text-[13px] text-ink-text-soft font-mono">
                            {item.section || '—'}
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr className="hover:bg-[#F9F6EE]/60 transition-colors">
                        <td className="py-2.5 px-3 text-[12px] font-mono text-ink-text-faint text-center">1</td>
                        <td className="py-2.5 px-3 text-[13px] font-semibold text-ink-text">{c.act || '—'}</td>
                        <td className="py-2.5 px-3 text-[13px] text-ink-text-soft font-mono">{c.section || c.sectionOfLaw || '—'}</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="py-4 text-center text-[13px] text-ink-text-faint italic bg-white rounded-lg border border-dashed border-rule">
                No Acts and Sections recorded for this case.
              </div>
            )}
          </div>

          {/* Sub-block B: Accused Government Officials (AGO Details) */}
          <div className="mt-8 pt-6 border-t border-[#E8DFC9]">
            <h5 className="text-[14px] font-serif font-bold text-ink-text mb-3 flex items-center gap-2">
              <Users className="w-4 h-4 text-[#000E89]" /> AGO Details (Accused Government Officials)
            </h5>
            {c.agos && c.agos.length > 0 ? (
              <AgoStayTable agos={c.agos} petitions={petitions} />
            ) : (
              <div className="py-4 text-center text-[13px] text-ink-text-faint italic bg-white rounded-lg border border-dashed border-rule">
                No Accused Government Officials recorded for this case.
              </div>
            )}
          </div>
        </Section>

        {/* Court Details */}
        {showCourtDetails && (
          <Section numeral={courtNumeral} title="Court Details" icon={Landmark}>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-5 gap-y-4">
              <Item label="Court Name" className="sm:col-span-2 lg:col-span-2">{c.courtName}</Item>
              <Item label="Name of the Spl PP" className="sm:col-span-2 lg:col-span-2">{c.sppName}</Item>
              <Item label="CC No" mono className="sm:col-span-1 lg:col-span-2">{c.ccNo}</Item>
              <Item label="Stage of the PT" className="sm:col-span-1 lg:col-span-2">{c.ptStage}</Item>
              {c.judgementResult && (
                <>
                  <Item label="Judgement Result" className="sm:col-span-1 lg:col-span-2">
                    <span className={c.judgementResult === 'Conviction' ? 'text-brick' : 'text-[#17683F]'}>{c.judgementResult}</span>
                  </Item>
                  <Item label={judgementDateLabel(c.judgementResult)} className="sm:col-span-1 lg:col-span-2">{formatCaseDate(c.judgementDate)}</Item>
                </>
              )}
            </div>
          </Section>
        )}

        {/* Hon'ble High Court — one card per petition, each with its own Supreme Court details */}
        {isStayCase && (
          <Section
            numeral={hcNumeral}
            title={`Hon'ble High Court — Stay Details${petitions.length > 1 ? ` (${petitions.length} petitions)` : ''}`}
            subtitle={petitions.length > 1 ? 'One block per petition, with the AGOs who filed it.' : 'For the AGO whose status is Stay.'}
            icon={Scale}
          >
            <div className="space-y-5">
              {petitions.map((p, idx) => {
                const pStatus = petitionStatus(p);
                const filedBy = petitionersOf(p, c.agos || []);
                const stayDays = pStatus === PENDING && p.hcStayDate ? daysBetween(p.hcStayDate) : null;
                const counselInfoStatus = p.hcCounselInfoStatus || (p.hcCounselInformedDate ? 'Given' : '');
                const parawiseStatus = p.hcParawiseStatus || (p.hcParawiseRemarksDate ? 'Submitted' : '');
                const hearingStatus = p.hcHearingStatus || (p.hcNextHearingDate ? 'Listed' : '');
                const showSc = p.hcClcOpinion === 'Fit' || p.petitionerAppealToSc === 'Yes' ||
                  !!(p.scPetitionType || p.scPetitionNo || p.scPetitionDate || p.scPetitionerName);

                return (
                  <div key={p.id} className="rounded-xl border border-[#D9CFB5] bg-white overflow-hidden">
                    <div className="flex items-center gap-3 flex-wrap px-4 py-3 bg-[#F8F5EE] border-b border-[#E3DAC4]">
                      <span className="px-2.5 py-1 rounded-md bg-[#000E89] text-white text-[12px] font-semibold">
                        {petitions.length > 1 ? `Petition ${idx + 1}` : 'Petition'}
                      </span>
                      <span className="font-mono text-[14.5px] font-bold text-ink-text">{petitionLabel(p) || 'Petition no. not recorded'}</span>
                      {p.hcBench && <span className="text-[12.5px] text-ink-text-soft">{p.hcBench} Bench</span>}
                      <span className={`stamp ${STATUS_META[pStatus].stamp} ml-auto`}>{p.hcCourtOrders || STATUS_META[pStatus].label}</span>
                    </div>

                    <div className="p-4 lg:p-5 space-y-5">
                      <div>
                        <div className="text-[11px] uppercase tracking-[0.08em] font-bold text-ink-text-soft mb-1.5">
                          {filedBy.length > 1 ? 'Petitioners (AGOs on Stay)' : 'Petitioner (AGO on Stay)'}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {filedBy.map(a => (
                            <span key={a.id} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#EEF2FB] border border-[#CBD8EF] text-[13px] font-semibold text-[#000E89]">
                              <UserCheck className="w-3.5 h-3.5" />
                              {a.name}
                              {a.designation && <span className="font-normal text-ink-text-soft">· {a.designation}</span>}
                              {a.department && <span className="font-normal text-ink-text-soft">· {a.department}</span>}
                            </span>
                          ))}
                          {filedBy.length === 0 && <span className="text-[13px] text-ink-text-faint">Not recorded</span>}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-5 gap-y-4">
                        <Item label="Petition Type">{p.hcPetitionType}</Item>
                        <Item label="Court Hall" mono>{p.hcCourtHall}</Item>
                        <Item label="Date of Petition">{formatCaseDate(p.hcPetitionDate)}</Item>
                        <Item label="Respondents">{p.hcRespondents}</Item>
                        <Item label="Date of Stay">{formatCaseDate(p.hcStayDate)}</Item>
                        <Item label="Stay Type">{p.hcStayType}</Item>
                        <Item label="Information about Counsel">{counselInfoStatus}</Item>
                        {counselInfoStatus === 'Given' && (
                          <Item label="Info Given to IO by Counsel">{formatCaseDate(p.hcCounselInformedDate)}</Item>
                        )}
                        <Item label="Parawise Remarks Status">{parawiseStatus}</Item>
                        {parawiseStatus === 'Submitted' && (
                          <Item label="Submitted Date (Parawise Remarks)">{formatCaseDate(p.hcParawiseRemarksDate)}</Item>
                        )}
                        <Item label="Hearing Status">{hearingStatus}</Item>
                        {hearingStatus === 'Listed' && (
                          <Item label="Next Hearing Date">{formatCaseDate(p.hcNextHearingDate)}</Item>
                        )}
                        <Item label="Orders of the Court">
                          {p.hcCourtOrders ? (
                            <span className={`stamp ${STATUS_META[pStatus].stamp}`}>{p.hcCourtOrders}</span>
                          ) : (
                            <span className="text-ink-text-soft">Pending (Stay)</span>
                          )}
                        </Item>
                        <Item label="Name of the Counsel">{p.hcCounselName}</Item>
                        <Item label="Intimation to CLC by Counsel">{formatCaseDate(p.hcClcIntimationDate)}</Item>
                        <Item label="Opinion of CLC">
                          {p.hcClcOpinion ? (
                            <span className={`font-bold ${p.hcClcOpinion === 'Fit' ? 'text-forest' : 'text-brick'}`}>{p.hcClcOpinion}</span>
                          ) : null}
                        </Item>
                        <Item label="Opinion Date">{formatCaseDate(p.hcClcOpinionDate)}</Item>
                        <Item label="Petitioner Appeal to Supreme Court">
                          {p.petitionerAppealToSc ? (
                            <span className={`font-bold ${p.petitionerAppealToSc === 'Yes' ? 'text-[#000E89]' : 'text-ink-text-soft'}`}>
                              {p.petitionerAppealToSc.toUpperCase()}
                            </span>
                          ) : null}
                        </Item>
                      </div>

                      {stayDays !== null && (
                        <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[12px] font-semibold text-amber-900 inline-flex items-center gap-2">
                          Stay for {formatDuration(stayDays)} (since {formatCaseDate(p.hcStayDate)}).
                        </div>
                      )}

                      {showSc && (
                        <div className="p-4 rounded-xl border border-[#CBD8EF] bg-[#F4F7FD]">
                          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.08em] text-[#000E89] mb-3 pb-1.5 border-b border-dashed border-[#CBD8EF]">
                            <Gavel className="w-3.5 h-3.5" /> Hon&apos;ble Supreme Court
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-5 gap-y-4">
                            <Item label="Petition Type">{p.scPetitionType}</Item>
                            <Item label="Petition No. / Diary No." mono>{p.scPetitionNo}</Item>
                            <Item label="Date of Petition">{formatCaseDate(p.scPetitionDate)}</Item>
                            <Item label="Petitioner Name">{p.scPetitionerName}</Item>
                            <Item label="Respondents">{p.scRespondents}</Item>
                            <Item label="Hearing Date">{formatCaseDate(p.scHearingDate)}</Item>
                            <Item label="Orders of the Court">{p.scCourtOrders}</Item>
                            <Item label="Name of the Counsel">{p.scCounselName}</Item>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </Section>
        )}

        {/* Audit Information */}
        <Section numeral={auditNumeral} title="Audit Information" icon={Calendar}>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-5 gap-y-4">
            <Item label="Created By">{c.createdBy?.fullName || c.createdBy?.email}</Item>
            <Item label="Created At">{formatDateTime(c.createdAt)}</Item>
            <Item label="Updated By">{c.updatedBy?.fullName || c.updatedBy?.email}</Item>
            <Item label="Updated At">{formatDateTime(c.updatedAt)}</Item>
          </div>
        </Section>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        title="Delete Court Case?"
        message={`Are you sure you want to delete Cr. No. ${c.crimeNo}? This action cannot be undone.`}
        confirmLabel="Delete"
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(false)}
      />
    </div>
  );
}
