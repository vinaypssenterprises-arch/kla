/**
 * One-time clean-up (December 2026).
 *
 * 1. "Register FIR" and "Registered FIR" are the same PE status. Petitions with "Register FIR"
 *    are moved to "Registered FIR" (each gets a history line saying so), and the "Register FIR"
 *    entry is removed from the PE Status master.
 * 2. The project has 32 Lokayukta units. The districts Bengaluru Urban, Dakshina Kannada,
 *    Ramanagara and Uttara Kannada are not units (their units are Bengaluru City 1/2, Mangalore,
 *    Bengaluru South and Karwar) and are removed — only when no user, officer, designation,
 *    court case, staff sanction or petition uses them; otherwise they are left and reported.
 *
 * They kept coming back because prisma/seed.js (run on every start of the backend container)
 * re-created missing districts and master items. The seed now fills only an empty table or
 * category, so after this clean-up they stay removed.
 *
 * Safe to re-run: every step only changes what is still there.
 *
 *   node scripts/merge_register_fir_and_remove_extra_districts.js --dry-run   # report only
 *   node scripts/merge_register_fir_and_remove_extra_districts.js             # apply
 * Restart the backend afterwards (it also keeps a short in-memory cache).
 */
const prisma = require('../prismaClient');
const redisClient = require('../redisClient');

const DRY_RUN = process.argv.includes('--dry-run');
const OLD_PE = 'Register FIR';
const NEW_PE = 'Registered FIR';
const EXTRA_DISTRICTS = ['Bengaluru Urban', 'Dakshina Kannada', 'Ramanagara', 'Uttara Kannada'];

const tag = DRY_RUN ? '[dry-run] ' : '';
const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

async function mergePeStatus() {
  const petitions = (await prisma.petition.findMany({
    where: { peStatus: { not: null } },
    select: { id: true, petitionNo: true, district: true, status: true, peStatus: true }
  })).filter(p => same(p.peStatus, OLD_PE));

  for (const p of petitions) {
    console.log(`${tag}PE status ${p.petitionNo} (${p.district}): "${p.peStatus}" -> "${NEW_PE}"`);
    if (DRY_RUN) continue;
    await prisma.$transaction([
      prisma.petition.update({ where: { id: p.id }, data: { peStatus: NEW_PE } }),
      prisma.petitionHistory.create({
        data: {
          petitionId: p.id,
          fromStatus: p.status,
          toStatus: p.status,
          action: 'ADMIN_UPDATE',
          remarks: `PE Status "${OLD_PE}" changed to "${NEW_PE}" (the two were the same status; merged by the system)`
        }
      })
    ]);
  }

  const items = (await prisma.masterItem.findMany({ where: { category: 'peStatus' } }));
  const oldItems = items.filter(i => same(i.name, OLD_PE));
  const hasNew = items.some(i => same(i.name, NEW_PE));
  for (const item of oldItems) {
    if (!hasNew) {
      // No "Registered FIR" entry yet: rename this one instead of removing it
      console.log(`${tag}PE Status master: renamed "${item.name}" to "${NEW_PE}"`);
      if (!DRY_RUN) await prisma.masterItem.update({ where: { id: item.id }, data: { name: NEW_PE } });
    } else {
      console.log(`${tag}PE Status master: removed "${item.name}"`);
      if (!DRY_RUN) await prisma.masterItem.delete({ where: { id: item.id } });
    }
  }
  return { petitions: petitions.length, masterItems: oldItems.length };
}

async function removeExtraDistricts() {
  let removed = 0;
  const kept = [];
  for (const name of EXTRA_DISTRICTS) {
    const d = await prisma.district.findUnique({
      where: { name },
      include: {
        _count: { select: { users: true, userAccess: true, officers: true, designations: true, courtCases: true, staffSanctions: true } }
      }
    });
    if (!d) continue;
    const petitions = await prisma.petition.count({ where: { district: { equals: name, mode: 'insensitive' } } });
    const used = Object.entries({ ...d._count, petitions }).filter(([, n]) => n > 0);
    if (used.length) {
      kept.push(name);
      console.log(`KEPT district "${name}" — still used by ${used.map(([k, n]) => `${n} ${k}`).join(', ')}. Move these to the right unit first.`);
      continue;
    }
    console.log(`${tag}District removed: "${name}"`);
    if (!DRY_RUN) await prisma.district.delete({ where: { id: d.id } });
    removed++;
  }
  return { removed, kept };
}

async function main() {
  const pe = await mergePeStatus();
  const districts = await removeExtraDistricts();

  if (!DRY_RUN) {
    // Cached lists and counts that showed the old values
    await redisClient.del('districts:all');
    await redisClient.del('master-items:peStatus');
    await redisClient.del('petitions:stats');
    await redisClient.delPattern('petitions:');
    await redisClient.delPattern('analytics:');
    await redisClient.delPattern('designations:');
    await redisClient.delPattern('officers:');
    await redisClient.delPattern('courtcases:');
  }

  const total = await prisma.district.count();
  console.log(`\n${DRY_RUN ? 'DRY RUN — nothing was changed.\n' : ''}` +
    `Petitions moved to "${NEW_PE}": ${pe.petitions} · "${OLD_PE}" master entries: ${pe.masterItems} · ` +
    `districts removed: ${districts.removed}${districts.kept.length ? ` · kept (in use): ${districts.kept.join(', ')}` : ''} · ` +
    `districts on record now: ${total}${DRY_RUN ? ' (before changes)' : ''}`);
}

main()
  .catch((e) => { console.error(e); process.exitCode = 1; })
  .finally(async () => {
    await prisma.$disconnect();
    process.exit(process.exitCode || 0);
  });
