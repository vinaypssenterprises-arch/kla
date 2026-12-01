/**
 * One-time migration to the "status per AGO" court case model.
 *
 * Before: a court case held one set of hc* / sc* columns and a case-level "Is the Case is Stay".
 * Now:    every AGO has a status (Under investigation / Charge Sheeted / Stay); the AGOs on Stay
 *         are the petitioners of a CourtCasePetition row, which carries the stay details.
 *
 * For each case this script
 *   1. creates the petition from the legacy columns, when the case was on stay and has none;
 *   2. gives a petition that has no petitioner its AGOs — the AGOs whose name matches the old
 *      free-text "Petitioner Name", or every AGO of the case when none matches (the old record
 *      marked the whole case as stayed). A case without AGOs gets one from the petitioner name;
 *   3. fills each AGO's status: Stay for petitioners, otherwise from the stage of the case
 *      (Charge Sheeted / PT → Charge Sheeted, anything else → Under investigation);
 *   4. sets the case's stay flag to match.
 * The legacy columns are left untouched as a backup.
 *
 * Safe to re-run: every step only fills in what is missing.
 *
 *   node scripts/migrate_court_case_petitions.js --dry-run   # report only
 *   node scripts/migrate_court_case_petitions.js             # apply
 */
const prisma = require('../prismaClient');

const DRY_RUN = process.argv.includes('--dry-run');
const STAY = 'Stay';

const hasLegacyStayDetails = (c) => Boolean(
  c.hcBench || c.hcPetitionNo || c.wpCrlpNo || c.hcStayDate || c.stayDate ||
  c.hcStayType || c.stayType || c.hcCourtOrders || c.hcCaseStatus
);

const statusFromStage = (stage) => (['Charge Sheeted', 'PT'].includes(stage) ? 'Charge Sheeted' : 'Under investigation');

const normName = (v) => String(v || '')
  .toLowerCase()
  .replace(/\b(sri|smt|shri|mr|mrs|ms|dr|kum)\b\.?/g, ' ')
  .replace(/[^\p{L}\p{N}]+/gu, ' ')
  .trim();

// AGOs named in the old free-text petitioner field ("A, B and C")
const agosNamedIn = (petitionerText, agos) => {
  const wanted = String(petitionerText || '').split(/[,;&\n]|\band\b/i).map(normName).filter(Boolean);
  return agos.filter(a => normName(a.name) && wanted.includes(normName(a.name)));
};

const legacyPetition = (c) => ({
  caseId: c.id,
  sortOrder: 0,
  hcBench: c.hcBench,
  hcCourtHall: c.hcCourtHall,
  hcPetitionType: c.hcPetitionType,
  hcPetitionNo: c.hcPetitionNo || c.wpCrlpNo,
  hcPetitionDate: c.hcPetitionDate,
  hcStayDate: c.hcStayDate || c.stayDate,
  hcStayType: c.hcStayType || c.stayType,
  hcCounselInformedDate: c.hcCounselInformedDate || c.sppInformedDate,
  hcRespondents: c.hcRespondents,
  hcParawiseRemarksDate: c.hcParawiseRemarksDate,
  hcNextHearingDate: c.hcNextHearingDate,
  hcCourtOrders: c.hcCourtOrders || c.hcCaseStatus,
  hcCounselName: c.hcCounselName,
  hcClcIntimationDate: c.hcClcIntimationDate,
  hcClcOpinion: c.hcClcOpinion,
  hcClcOpinionDate: c.hcClcOpinionDate,
  petitionerAppealToSc: c.petitionerAppealToSc,
  scPetitionType: c.scPetitionType,
  scPetitionNo: c.scPetitionNo || c.slpNo,
  scPetitionDate: c.scPetitionDate,
  scPetitionerName: c.scPetitionerName,
  scRespondents: c.scRespondents,
  scHearingDate: c.scHearingDate,
  scCourtOrders: c.scCourtOrders || c.scCaseStatus,
  scCounselName: c.scCounselName
});

(async () => {
  const cases = await prisma.courtCase.findMany({
    include: { agos: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] }, petitions: true, district: { select: { name: true } } },
    orderBy: { createdAt: 'asc' }
  });

  const report = { total: cases.length, petitionsCreated: 0, agosLinked: 0, agosCreated: 0, statusesSet: 0, unchanged: 0 };

  for (const c of cases) {
    const notes = [];
    // Work on plain copies so a dry run reports exactly what a real run would do
    const agos = c.agos.map(a => ({ ...a }));
    const petitions = c.petitions.map(p => ({ ...p }));

    await prisma.$transaction(async (tx) => {
      // 1. Legacy stay case without a petition row
      const wasStay = c.isCaseStay === 'Yes' || (c.isCaseStay == null && (hasLegacyStayDetails(c) || c.caseStage === 'Stay'));
      if (petitions.length === 0 && wasStay) {
        const data = legacyPetition(c);
        const created = DRY_RUN ? { ...data, id: 'new-petition' } : await tx.courtCasePetition.create({ data });
        petitions.push(created);
        report.petitionsCreated++;
        notes.push(`petition ${data.hcPetitionType || ''} ${data.hcPetitionNo || '(no number)'}`.replace(/\s+/g, ' '));
      }

      // 2. Petitions nobody is a petitioner of
      for (const p of petitions) {
        if (agos.some(a => a.petitionId === p.id)) continue;
        const free = agos.filter(a => !a.petitionId);
        const named = agosNamedIn(c.hcPetitionerName, free);
        const petitioners = named.length ? named : free;

        if (petitioners.length === 0) {
          const name = (c.hcPetitionerName || '').trim() || 'Petitioner not recorded';
          const row = { caseId: c.id, name, status: STAY, petitionId: p.id, sortOrder: agos.length };
          const created = DRY_RUN ? { ...row, id: 'new-ago' } : await tx.courtCaseAgo.create({ data: row });
          agos.push(created);
          report.agosCreated++;
          notes.push(`AGO "${name}" created as the petitioner`);
        } else {
          petitioners.forEach(a => { a.petitionId = p.id; a.status = STAY; a.changed = true; });
          report.agosLinked += petitioners.length;
          notes.push(`${named.length ? 'petitioner' : 'all AGOs'} on Stay: ${petitioners.map(a => a.name || '(no name)').join(', ')}`);
        }
      }

      // 3. Status for every AGO that has none
      agos.filter(a => !a.status).forEach(a => {
        a.status = a.petitionId ? STAY : statusFromStage(c.caseStage);
        a.changed = true;
        report.statusesSet++;
        notes.push(`${a.name || 'AGO'}: ${a.status}`);
      });

      if (!DRY_RUN) {
        for (const a of agos.filter(x => x.changed)) {
          await tx.courtCaseAgo.update({ where: { id: a.id }, data: { status: a.status, petitionId: a.petitionId } });
        }
      }

      // 4. Case-level stay flag follows the AGOs
      const isCaseStay = agos.some(a => a.status === STAY) ? 'Yes' : 'No';
      if (c.isCaseStay !== isCaseStay) {
        notes.push(`stay flag ${c.isCaseStay ?? 'unset'} → ${isCaseStay}`);
        if (!DRY_RUN) await tx.courtCase.update({ where: { id: c.id }, data: { isCaseStay } });
      }
    });

    if (notes.length) console.log(`${DRY_RUN ? '[dry-run] ' : ''}${c.crimeNo} (${c.district?.name || '—'}): ${notes.join(' · ')}`);
    else report.unchanged++;
  }

  console.log(`\n${DRY_RUN ? 'DRY RUN — nothing was changed.\n' : ''}` +
    `Cases: ${report.total} · petitions created: ${report.petitionsCreated} · AGOs put on Stay: ${report.agosLinked} · ` +
    `AGOs created: ${report.agosCreated} · statuses filled: ${report.statusesSet} · already up to date: ${report.unchanged}`);
  process.exit(0);
})().catch(err => {
  console.error('Migration failed:', err);
  process.exit(1);
});
