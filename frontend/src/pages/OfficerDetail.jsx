import { apiFetch } from '../lib/api';
import { canUseDistrictId } from '../lib/userDistricts';
import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  ArrowLeft, Pencil, ArrowRightLeft, AlertTriangle, Download, Printer, Shield, MapPin, Phone,
  Calendar, FileText, Briefcase, GraduationCap, Clock, UserCheck, Copy, Check, Award, History, ChevronRight
} from 'lucide-react';
import OfficerLifecycleModal from '../components/officers/OfficerLifecycleModal';
import MovementDetailsModal from '../components/officers/MovementDetailsModal';
import {
  MOVEMENT_STATUS, actionLabel, actionTone, fmtDay, destinationOf, detailOf
} from '../lib/movementHistory';
import { exportOfficerProfileToPdf } from '../lib/exports';
import { useToast } from '../components/ui/ToastProvider';
import { canWriteStaff } from '../lib/staff';

function CopyableValue({ value, mono = false, className = '' }) {
  const [copied, setCopied] = useState(false);
  const handleCopy = () => {
    if (!value || value === '—') return;
    navigator.clipboard?.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  if (!value || value === '—') {
    return <span className="text-ink-text-faint font-normal italic">—</span>;
  }

  return (
    <div className={`inline-flex items-center gap-1.5 group ${className}`}>
      <span className={mono ? 'font-mono' : ''}>{value}</span>
      <button
        type="button"
        onClick={handleCopy}
        title={copied ? 'Copied!' : 'Copy to clipboard'}
        className="opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity p-1 rounded hover:bg-parchment text-ink-text-soft hover:text-ink-text"
      >
        {copied ? (
          <Check className="w-3.5 h-3.5 text-[#1E6935]" />
        ) : (
          <Copy className="w-3.5 h-3.5" />
        )}
      </button>
    </div>
  );
}

function Section({ numeral, title, subtitle, icon: Icon, children }) {
  return (
    <div className="bg-[#FFFDF7] border border-rule rounded-m p-6 lg:p-7 shadow-soft w-full">
      <div className="flex items-start gap-3 mb-5">
        {Icon && (
          <div className="w-9 h-9 rounded-lg bg-[#E8EEF9] border border-[#CBD8EF] flex items-center justify-center text-[#000E89] flex-shrink-0 mt-0.5 shadow-2xs">
            <Icon className="w-4.5 h-4.5" />
          </div>
        )}
        <div>
          <h4 className="text-[16.5px] text-ink-text font-serif font-semibold flex items-baseline gap-2">
            <span className="font-mono text-[13px] text-brass font-semibold">{numeral}.</span> {title}
          </h4>
          {subtitle && <p className="text-[12px] text-ink-text-faint mt-0.5">{subtitle}</p>}
        </div>
      </div>
      {children}
    </div>
  );
}

function Item({ label, children, mono, fullWidth, className = '' }) {
  return (
    <div className={`${fullWidth ? 'col-span-full' : ''} ${className}`}>
      <div className="text-[11px] uppercase tracking-[0.08em] font-bold text-ink-text-soft">{label}</div>
      <div className={`text-ink-text mt-1 text-[13.5px] font-semibold ${mono ? 'font-mono' : ''}`}>
        {children || <span className="text-ink-text-faint font-normal italic">—</span>}
      </div>
    </div>
  );
}

const LIFECYCLE_LABELS = {
  TRANSFER: 'Internal Transfer',
  RETIREMENT: 'Retirement',
  OUT_FROM_LOKAYUKTA: 'Relieve from Lokayukta'
};

// Officers and staff (PSI, ASI, CHC, CPC…) both open here; a staff record shows as staff
export default function OfficerDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { showSuccess, showError } = useToast();
  const [officer, setOfficer] = useState(null);
  const [districts, setDistricts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [lifecycleModalOpen, setLifecycleModalOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  // Transfers, retirements and relieving of this officer and of this post
  const [movements, setMovements] = useState(null);
  const [movementsError, setMovementsError] = useState(false);
  const [selectedMovement, setSelectedMovement] = useState(null);

  const loadMovements = useCallback(() => {
    setMovementsError(false);
    apiFetch(`/officers/${id}/history`)
      .then(res => (res.ok ? res.json() : Promise.reject(new Error('history'))))
      .then(data => setMovements(Array.isArray(data) ? data : []))
      .catch(() => { setMovements([]); setMovementsError(true); });
  }, [id]);

  const loadOfficer = useCallback(() => {
    setLoading(true);
    apiFetch(`/officers/${id}`)
      .then(res => (res.ok ? res.json() : Promise.reject(new Error('not found'))))
      .then(setOfficer)
      .catch(() => setNotFound(true))
      .finally(() => setLoading(false));
    loadMovements();
  }, [id, loadMovements]);

  useEffect(() => {
    loadOfficer();
    apiFetch('/districts')
      .then(res => res.json())
      .then(data => setDistricts(Array.isArray(data) ? data.filter(d => d.isActive) : []))
      .catch(() => {});
  }, [loadOfficer]);

  const formatDateTime = (d) =>
    d ? new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
  const formatDate = (d) =>
    d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';

  const role = localStorage.getItem('role');
  const isHeadOffice = localStorage.getItem('isHeadOffice') === '1';
  const currentUserId = localStorage.getItem('userId');
  const isStaff = !!officer?.isStaff;
  // Back returns to where the profile was opened from (the district roster keeps its filters)
  const goBack = () => {
    if (window.history.state?.idx > 0) navigate(-1);
    else navigate(officer?.districtId ? `/officers?districtId=${officer.districtId}` : '/officers');
  };
  const canEdit = (!isStaff || canWriteStaff()) && (
    role === 'admin' ||
    isHeadOffice ||
    (!!officer?.districtId && canUseDistrictId(officer.districtId)) ||
    officer?.createdById === currentUserId);

  // A retired or relieved staff record is closed — go back to the district's roster
  const handleLifecycleDone = async () => {
    if (!isStaff) return loadOfficer();
    const res = await apiFetch(`/officers/${id}`);
    if (!res.ok) {
      navigate(`/officers?districtId=${officer.districtId}`, { replace: true });
      return undefined;
    }
    return loadOfficer();
  };
  const isFilledPost =
    (officer?.workingStatus || 'Working') === 'Working' &&
    officer?.name &&
    officer?.name.trim().toLowerCase() !== 'vacant';

  const handleExportPdf = async () => {
    if (!officer) return;
    setExporting(true);
    try {
      await exportOfficerProfileToPdf(officer);
      showSuccess('Officer profile dossier exported successfully.');
    } catch (err) {
      console.error('Export error', err);
      showError('Failed to generate officer profile PDF.');
    } finally {
      setExporting(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  if (loading) {
    return (
      <div className="min-h-[400px] flex flex-col items-center justify-center gap-3 text-ink-text-soft">
        <div className="w-8 h-8 border-3 border-brass/30 border-t-brass rounded-full animate-spin" />
        <p className="text-[13px] font-medium">Loading officer profile...</p>
      </div>
    );
  }

  if (notFound || !officer) {
    return (
      <div className="min-h-[350px] flex flex-col items-center justify-center gap-4 text-center">
        <div className="w-12 h-12 rounded-full bg-brick-bg text-brick flex items-center justify-center">
          <AlertTriangle className="w-6 h-6" />
        </div>
        <div>
          <h3 className="text-[17px] font-serif font-bold text-ink-text">Officer Record Not Found</h3>
          <p className="text-[13px] text-ink-text-soft mt-1">The requested officer could not be located in the register.</p>
        </div>
        <button type="button" className="btn btn-secondary mt-2" onClick={goBack}>
          <ArrowLeft className="w-4 h-4" /> Back to All Officers
        </button>
      </div>
    );
  }

  const isWorking = (officer.workingStatus || 'Working') === 'Working';
  const officerName = officer.name && officer.name.trim() && officer.name.trim().toLowerCase() !== 'vacant'
    ? officer.name.trim()
    : 'Vacant Post';

  // Compute initials for avatar badge
  const initials = isFilledPost
    ? officerName
        .split(' ')
        .filter(Boolean)
        .slice(0, 2)
        .map(w => w[0]?.toUpperCase())
        .join('')
    : 'VP';

  return (
    <div className="w-full space-y-6">
      {/* Top Navigation & Action Toolbar */}
      <div className="flex items-center justify-between mb-2 flex-wrap gap-3 no-print">
        <button
          type="button"
          onClick={goBack}
          className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-ink-text-soft hover:text-ink-text transition-colors"
        >
          <ArrowLeft className="w-4 h-4" /> Back to All Officers
        </button>

        <div className="flex items-center gap-2.5 flex-wrap">
          {/* Individual Profile Export Button */}
          <button
            type="button"
            className="btn btn-secondary border-rule/80 hover:bg-parchment text-ink-text font-bold shadow-2xs"
            onClick={handleExportPdf}
            disabled={exporting}
            title="Download official PDF Profile Dossier"
          >
            <Download className="w-4 h-4 text-[#000E89]" />
            {exporting ? 'Generating PDF...' : 'Export Profile (PDF)'}
          </button>

          {/* Print Button */}
          <button
            type="button"
            className="btn btn-secondary border-rule/80 hover:bg-parchment text-ink-text font-bold shadow-2xs"
            onClick={handlePrint}
            title="Print Profile Sheet"
          >
            <Printer className="w-4 h-4 text-brass" />
            Print
          </button>

          {/* Transfer / Relieve Button */}
          {canEdit && isFilledPost && (
            <button
              type="button"
              className="btn btn-secondary border-brass/60 text-ink-text hover:bg-parchment shadow-2xs"
              onClick={() => setLifecycleModalOpen(true)}
            >
              <ArrowRightLeft className="w-4 h-4 text-brass" />
              {isStaff ? 'Internal Transfer / Retire / Relieve' : 'Internal Transfer / Relieve'}
            </button>
          )}

          {/* Edit Officer Button */}
          {canEdit && (
            <button
              type="button"
              className="btn btn-primary shadow-sm"
              onClick={() => navigate(`/officers/${id}/edit`)}
            >
              <Pencil className="w-4 h-4" />
              Edit {isStaff ? 'Staff' : 'Officer'}
            </button>
          )}
        </div>
      </div>

      {/* Hero Officer Profile Card */}
      <div className="bg-[#FFFDF7] border border-rule rounded-m p-6 lg:p-7 shadow-soft w-full relative overflow-hidden">
        {/* Top subtle decorative strip */}
        <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-[#000E89] via-brass to-[#000E89]" />

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 pt-1">
          {/* Left Avatar & Officer Identity */}
          <div className="flex items-start sm:items-center gap-4">
            {/* Officer Avatar Badge */}
            <div
              className={`w-16 h-16 sm:w-18 sm:h-18 rounded-2xl flex items-center justify-center font-serif text-[22px] font-bold text-white shadow-md ring-4 flex-shrink-0 ${
                isWorking
                  ? 'bg-gradient-to-br from-[#000E89] to-[#1F2C48] ring-[#E8EEF9]'
                  : 'bg-gradient-to-br from-[#9A6700] to-[#E68A00] ring-[#FEF6E7]'
              }`}
            >
              {isWorking ? (
                initials
              ) : (
                <Shield className="w-8 h-8 text-white/90" />
              )}
            </div>

            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h2 className="text-[23px] font-serif font-bold text-ink-text leading-tight">
                  {officerName}
                </h2>

                {/* Working Status Pill */}
                <span
                  className={`inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full text-[11.5px] font-bold border tracking-wide shadow-2xs ${
                    isWorking
                      ? 'bg-[#EBF7EE] text-[#1E6935] border-[#BBE5C6]'
                      : 'bg-[#FEF6E7] text-[#9A6700] border-[#F2C94C]'
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      isWorking ? 'bg-[#1E6935] animate-pulse' : 'bg-[#E68A00]'
                    }`}
                  />
                  {isWorking ? 'Working (Active Post)' : 'Vacant Post'}
                </span>
              </div>

              {/* Clean, Non-slanted Modern Designation & District Badges */}
              <div className="flex items-center gap-2 mt-2 flex-wrap">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-[12px] font-bold tracking-wide uppercase bg-[#E8EEF9] text-[#000E89] border border-[#CBD8EF] shadow-2xs font-mono">
                  <Shield className="w-3.5 h-3.5 text-[#000E89]" />
                  {officer.designation}
                </span>

                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[12px] font-semibold bg-[#FAF6ED] text-ink-text border border-rule/80">
                  <MapPin className="w-3.5 h-3.5 text-brass" />
                  {officer.district?.name || 'District Unit'}
                </span>
              </div>
            </div>
          </div>

          {/* Right District / Quick Summary */}
          <div className="flex flex-col md:items-end justify-center text-[12.5px] text-ink-text-soft border-t md:border-t-0 md:border-l border-rule/60 pt-4 md:pt-0 md:pl-6">
            <div className="text-[11px] uppercase tracking-wider font-bold text-ink-text-soft">Jurisdiction Unit</div>
            <div className="text-[15px] font-serif font-bold text-ink-text mt-0.5">
              {officer.district?.name} Police Wing
            </div>
            {officer.kgidNumber && (
              <div className="font-mono text-[12px] font-bold text-[#000E89] mt-1 bg-[#E8EEF9]/60 px-2.5 py-0.5 rounded border border-[#CBD8EF]/60">
                KGID: {officer.kgidNumber}
              </div>
            )}
          </div>
        </div>

        {/* Quick Info Grid Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-6 pt-5 border-t border-rule/70">
          <div className="p-3 rounded-lg bg-white border border-rule/70 shadow-2xs">
            <div className="text-[10.5px] uppercase tracking-wider font-bold text-ink-text-soft flex items-center gap-1.5">
              <Phone className="w-3 h-3 text-[#000E89]" /> Govt (CUG) Mobile
            </div>
            <div className="text-[13px] font-bold font-mono text-ink-text mt-1">
              <CopyableValue value={officer.mobile} mono />
            </div>
          </div>

          <div className="p-3 rounded-lg bg-white border border-rule/70 shadow-2xs">
            <div className="text-[10.5px] uppercase tracking-wider font-bold text-ink-text-soft flex items-center gap-1.5">
              <Award className="w-3 h-3 text-brass" /> KGID Number
            </div>
            <div className="text-[13px] font-bold font-mono text-ink-text mt-1">
              <CopyableValue value={officer.kgidNumber} mono />
            </div>
          </div>

          <div className="p-3 rounded-lg bg-white border border-rule/70 shadow-2xs">
            <div className="text-[10.5px] uppercase tracking-wider font-bold text-ink-text-soft flex items-center gap-1.5">
              <Calendar className="w-3 h-3 text-[#1E6935]" /> Present Office Date
            </div>
            <div className="text-[13px] font-bold text-ink-text mt-1">
              {formatDate(officer.reportingDate)}
            </div>
          </div>

          <div className="p-3 rounded-lg bg-white border border-rule/70 shadow-2xs">
            <div className="text-[10.5px] uppercase tracking-wider font-bold text-ink-text-soft flex items-center gap-1.5">
              <MapPin className="w-3 h-3 text-[#9A6700]" /> Native District
            </div>
            <div className="text-[13px] font-bold text-ink-text mt-1">
              {officer.nativePlace || <span className="text-ink-text-faint font-normal italic">—</span>}
            </div>
          </div>
        </div>
      </div>

      {/* Pending Approval Banner */}
      {officer.pendingLifecycleRequest && (
        <div className="bg-[#FEF6E7] border border-[#F2C94C] rounded-m p-5 text-[13px] flex items-start gap-3.5 shadow-xs">
          <AlertTriangle className="w-5 h-5 text-[#9A6700] flex-shrink-0 mt-0.5" />
          <div className="flex-1">
            <div className="font-bold text-[#9A6700] text-[14px]">
              Pending Approval: {LIFECYCLE_LABELS[officer.pendingLifecycleRequest.details?.lifecycleType] || officer.pendingLifecycleRequest.details?.lifecycleType || officer.pendingLifecycleRequest.type} Request
            </div>
            <p className="text-ink-text-soft mt-1 leading-relaxed">
              Submitted by <strong>{officer.pendingLifecycleRequest.requestedByName || 'User'}</strong> on {formatDate(officer.pendingLifecycleRequest.createdAt)} (Order: <strong>{officer.pendingLifecycleRequest.details?.orderNumber || '—'}</strong>).
              {officer.pendingLifecycleRequest.details?.targetDistrictName && (
                <span> Target: <strong>{officer.pendingLifecycleRequest.details?.targetDesignation}</strong> ({officer.pendingLifecycleRequest.details?.targetDistrictName}) {officer.pendingLifecycleRequest.details?.isSwap ? '(Mutual Swap)' : ''}.</span>
              )}
            </p>
            <div className="mt-2 inline-flex items-center gap-1.5 text-[12px] font-bold text-amber-900 bg-amber-100/80 px-2.5 py-1 rounded">
              <Clock className="w-3.5 h-3.5" /> Waiting for Administrator review and approval.
            </div>
          </div>
        </div>
      )}

      {/* SECTION A: Officer Information */}
      <Section
        numeral="A"
        title="Officer & Posting Information"
        subtitle="Primary cadre deployment, rank, identity numbers, and personal qualifications."
        icon={UserCheck}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-5">
          <Item label="District Unit">
            <span className="font-bold text-[#000E89]">{officer.district?.name}</span>
          </Item>

          <Item label="Officer Name">
            <span className="font-bold text-maroon text-[14.5px]">
              {officer.name && officer.name.trim() && officer.name.trim().toLowerCase() !== 'vacant' ? (
                officer.name
              ) : (
                <span className="text-ink-text-faint font-normal italic">Vacant Post</span>
              )}
            </span>
          </Item>

          <Item label="Designation / Post">
            <span className="inline-flex items-center px-2.5 py-0.5 rounded text-[11.5px] font-bold tracking-wide uppercase bg-[#E8EEF9] text-[#000E89] border border-[#CBD8EF] font-mono shadow-2xs">
              {officer.designation}
            </span>
          </Item>

          {!isStaff && (
          <Item label="Working Status">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11.5px] font-bold border tracking-wide ${
                isWorking
                  ? 'bg-[#EBF7EE] text-[#1E6935] border-[#BBE5C6]'
                  : 'bg-[#FEF6E7] text-[#9A6700] border-[#F2C94C]'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  isWorking ? 'bg-[#1E6935]' : 'bg-[#E68A00]'
                }`}
              />
              {officer.workingStatus || 'Working'}
            </span>
          </Item>
          )}

          <Item label="Govt (CUG) Mobile Number">
            <CopyableValue value={officer.mobile} mono />
          </Item>

          <Item label="KGID Number">
            <CopyableValue value={officer.kgidNumber} mono />
          </Item>

          <Item label="Date of Joined to Department (Appointment to Service)">
            {formatDate(officer.dateOfJoiningDept)}
          </Item>

          <Item label="Education and Qualification">
            {officer.educationQualification}
          </Item>

          <Item label="Reporting Present Office Date">
            {formatDate(officer.reportingDate)}
          </Item>

          <Item label="Personal Mobile Number">
            <CopyableValue value={officer.personalMobile} mono />
          </Item>
        </div>
      </Section>

      {/* SECTION B: Training Information */}
      <Section
        numeral="B"
        title="Training Information"
        subtitle="Foundation and departmental training district and tenure duration."
        icon={GraduationCap}
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-6 gap-y-5">
          <Item label="Training District">
            {officer.trainingPlace ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded bg-white border border-rule/80 text-[13px] font-semibold">
                <MapPin className="w-3.5 h-3.5 text-brass" /> {officer.trainingPlace}
              </span>
            ) : null}
          </Item>

          <Item label="Training From Date">
            {formatDate(officer.trainingFromDate)}
          </Item>

          <Item label="Training To Date">
            {formatDate(officer.trainingToDate)}
          </Item>
        </div>
      </Section>

      {/* SECTION C: Address Information */}
      <Section
        numeral="C"
        title="Address Information"
        subtitle="Native district jurisdiction, present residential quarters, and permanent domicile address."
        icon={MapPin}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-5">
          <div className="sm:col-span-2">
            <Item label="Native District">
              {officer.nativePlace ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-[#FAF6ED] border border-rule text-[#000E89] text-[13px] font-bold">
                  <MapPin className="w-3.5 h-3.5 text-[#000E89]" /> {officer.nativePlace}
                </span>
              ) : null}
            </Item>
          </div>

          <Item label="Present Residence Address" fullWidth>
            <div className="p-3.5 rounded-lg bg-white border border-rule/70 text-[13.5px] leading-relaxed text-ink-text">
              {officer.presentAddress || <span className="text-ink-text-faint font-normal italic">Not recorded</span>}
            </div>
          </Item>

          <Item label="Permanent Address" fullWidth>
            <div className="p-3.5 rounded-lg bg-white border border-rule/70 text-[13.5px] leading-relaxed text-ink-text">
              {officer.permanentAddress || <span className="text-ink-text-faint font-normal italic">Not recorded</span>}
            </div>
          </Item>
        </div>
      </Section>

      {/* SECTION D: Previous Working Places from Joining to Present */}
      <Section
        numeral="D"
        title="Previous Working Places from Joining to Present"
        subtitle="Chronological record of earlier postings, designations, police stations, and tenures."
        icon={Briefcase}
      >
        {(!officer.previousPlaces || officer.previousPlaces.length === 0) ? (
          <div className="py-8 text-center text-[13px] text-ink-text-faint italic bg-white rounded-lg border border-dashed border-rule">
            No previous working places recorded for this officer.
          </div>
        ) : (
          <div className="border border-rule rounded-xl overflow-hidden bg-white shadow-2xs">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-[12.5px] table-fixed">
                <thead>
                  <tr className="bg-[#F8F5EE] border-b border-[#E3DAC4] text-ink-text-soft text-[11px] uppercase tracking-wider font-bold">
                    <th className="py-3 px-3 text-center w-12">#</th>
                    <th className="py-3 px-3 text-left w-[28%]">Designation</th>
                    <th className="py-3 px-3 text-left w-[28%]">Police Station / Unit</th>
                    <th className="py-3 px-3 text-left w-[24%]">District</th>
                    <th className="py-3 px-3 text-center w-[20%]">Tenure Period</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFEAD9]">
                  {officer.previousPlaces.map((p, idx) => (
                    <tr key={p.id || idx} className="hover:bg-[#F9F6EE]/60 transition-colors">
                      <td className="py-3 px-3 font-mono text-center text-ink-text-soft font-semibold text-[12px]">
                        {idx + 1}
                      </td>

                      {/* Clean Straight Designation Badge (NO TILT / NO CROSS) */}
                      <td className="py-3 px-3">
                        {p.designation ? (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded text-[11px] font-bold tracking-wide uppercase bg-[#E8EEF9] text-[#000E89] border border-[#CBD8EF] font-mono shadow-2xs">
                            {p.designation}
                          </span>
                        ) : (
                          <span className="font-semibold text-ink-text">{p.place || '—'}</span>
                        )}
                      </td>

                      <td className="py-3 px-3 text-ink-text font-medium">
                        {p.policeStation || '—'}
                      </td>

                      <td className="py-3 px-3 text-ink-text font-semibold">
                        {p.district ? (
                          <span className="inline-flex items-center gap-1 text-[12.5px]">
                            <MapPin className="w-3 h-3 text-brass flex-shrink-0" />
                            {p.district}
                          </span>
                        ) : '—'}
                      </td>

                      <td className="py-3 px-3 font-mono text-center text-ink-text text-[11.5px] whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 bg-[#FAF6ED] px-2 py-0.5 rounded border border-rule/70">
                          <Calendar className="w-3 h-3 text-brass" />
                          {p.fromDate ? formatDate(p.fromDate) : (p.fromYear || '—')} &rarr; {p.toDate ? formatDate(p.toDate) : (p.toYear || 'Present')}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Section>

      {/* SECTION E: Movement History (transfers, retirement, relieving) */}
      <Section
        numeral="E"
        title="Movement History"
        subtitle={isFilledPost
          ? 'Internal transfers, retirement and relieving of this officer, and of this post (who left it or joined it).'
          : 'Who left this post or joined it — internal transfers, retirements and relieving.'}
        icon={History}
      >
        {movements === null ? (
          <div className="h-20 skeleton-card rounded-lg" />
        ) : movementsError ? (
          <div className="py-6 text-center text-[13px] text-brick bg-white rounded-lg border border-dashed border-rule">
            Movement history could not be loaded.{' '}
            <button type="button" className="underline font-semibold" onClick={loadMovements}>Retry</button>
          </div>
        ) : movements.length === 0 ? (
          <div className="py-8 text-center text-[13px] text-ink-text-faint italic bg-white rounded-lg border border-dashed border-rule">
            No transfer, retirement or relieving recorded for this {isStaff ? 'staff member' : isFilledPost ? 'officer or post' : 'post'}.
          </div>
        ) : (
          <div className="border border-rule rounded-xl overflow-hidden bg-white shadow-2xs">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-[12.5px] min-w-[900px]">
                <thead>
                  <tr className="bg-[#F8F5EE] border-b border-[#E3DAC4] text-ink-text-soft text-[11px] uppercase tracking-wider font-bold">
                    <th className="py-3 px-3 text-left">Effective Date</th>
                    <th className="py-3 px-3 text-left">Action</th>
                    <th className="py-3 px-3 text-left">Name</th>
                    <th className="py-3 px-3 text-left">From District</th>
                    <th className="py-3 px-3 text-left">To</th>
                    <th className="py-3 px-3 text-left">New Post / Details</th>
                    <th className="py-3 px-3 text-left">Order No.</th>
                    <th className="py-3 px-3 text-left">Status</th>
                    <th className="w-8" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFEAD9]">
                  {movements.map(m => (
                    <tr
                      key={`${m.id}-${m.relation}`}
                      onClick={() => setSelectedMovement(m)}
                      onKeyDown={ev => { if (ev.key === 'Enter') setSelectedMovement(m); }}
                      tabIndex={0}
                      className="cursor-pointer hover:bg-[#F9F6EE]/80 focus:bg-[#F4F7FD] focus:outline-none transition-colors"
                    >
                      <td className="py-3 px-3 font-mono font-semibold whitespace-nowrap">{fmtDay(m.effectiveDate) || '—'}</td>
                      <td className="py-3 px-3">
                        <span className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold border whitespace-nowrap ${actionTone(m)}`}>{actionLabel(m)}</span>
                      </td>
                      <td className="py-3 px-3 font-semibold text-ink-text">
                        {m.officerName || '—'}
                        {m.relation === 'post' && (
                          <span className="block text-[11px] font-normal text-ink-text-soft">earlier on this post</span>
                        )}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">{m.fromDistrict || '—'}</td>
                      <td className="py-3 px-3 font-semibold">{destinationOf(m) || '—'}</td>
                      <td className="py-3 px-3 text-ink-text-soft max-w-[240px]">{detailOf(m) || '—'}</td>
                      <td className="py-3 px-3 font-mono max-w-[200px]"><span className="line-clamp-2 break-words" title={m.orderNumber}>{m.orderNumber || '—'}</span></td>
                      <td className="py-3 px-3">
                        <span className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap ${MOVEMENT_STATUS[m.status]?.tone || ''}`}>
                          {MOVEMENT_STATUS[m.status]?.label || m.status}
                        </span>
                      </td>
                      <td className="py-3 px-2 text-ink-text-faint"><ChevronRight className="w-4 h-4" /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
        <div className="mt-3 flex justify-end">
          <button
            type="button"
            className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[#000E89] hover:underline"
            onClick={() => navigate(`/officers/history${isFilledPost ? `?q=${encodeURIComponent(officer.kgidNumber || officer.name)}` : ''}`)}
          >
            <History className="w-3.5 h-3.5" /> Open full Movement History
          </button>
        </div>
      </Section>

      {/* SECTION F: Remarks */}
      <Section
        numeral="F"
        title="Remarks & Special Notes"
        subtitle="Official remarks, special commendations, or administration observations."
        icon={FileText}
      >
        <div className="p-4 rounded-xl bg-white border border-rule/80 text-[13.5px] leading-relaxed text-ink-text shadow-2xs">
          {officer.remarks ? (
            <p className="whitespace-pre-line">{officer.remarks}</p>
          ) : (
            <p className="text-ink-text-faint italic">No special remarks or notes recorded for this officer.</p>
          )}
        </div>
      </Section>

      {/* SECTION G: Audit Information */}
      <Section
        numeral="G"
        title="System Audit & Modification Record"
        subtitle="Tracking log of profile creation, updates, and timestamps."
        icon={Clock}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-4">
          <Item label="Created By">
            {officer.createdBy?.fullName || officer.createdBy?.email}
          </Item>

          <Item label="Created At" mono>
            {formatDateTime(officer.createdAt)}
          </Item>

          <Item label="Updated By">
            {officer.updatedBy?.fullName || officer.updatedBy?.email}
          </Item>

          <Item label="Updated At" mono>
            {formatDateTime(officer.updatedAt)}
          </Item>
        </div>
      </Section>

      {/* Lifecycle Action Modal */}
      <OfficerLifecycleModal
        open={lifecycleModalOpen}
        onClose={() => setLifecycleModalOpen(false)}
        officer={officer}
        districts={districts}
        onSuccess={handleLifecycleDone}
      />
      <MovementDetailsModal event={selectedMovement} onClose={() => setSelectedMovement(null)} />
    </div>
  );
}
