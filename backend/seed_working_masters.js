const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
const redisClient = require('./redisClient');

const WORKING_DESIGNATIONS = [
  "Police Constable (PC)",
  "Head Constable (HC)",
  "Assistant Sub-Inspector (ASI)",
  "Police Sub-Inspector (PSI)",
  "Circle Police Inspector (CPI)",
  "Police Inspector (PI)",
  "Assistant Commissioner of Police (ACP)",
  "Deputy Superintendent of Police (DySP)",
  "Additional Superintendent of Police (Addl. SP)",
  "Superintendent of Police (SP)",
  "Deputy Commissioner of Police (DCP)",
  "Additional Commissioner of Police (Addl. CP)",
  "Deputy Inspector General of Police (DIGP)",
  "Additional Director General of Police (ADGP)"
];

const WORKING_DISTRICTS = [
  "Bagalkote",
  "Ballari",
  "Belagavi",
  "Belagavi City",
  "Bengaluru City",
  "Bengaluru Rural",
  "Bengaluru South",
  "Bidar",
  "Chamarajanagar",
  "Chikkaballapura",
  "Chikkamagaluru",
  "Chitradurga",
  "Dakshina Kannada",
  "Davanagere",
  "Dharwad",
  "Hubballi-Dharwad City",
  "Gadag",
  "Hassan",
  "Haveri",
  "Kalaburagi",
  "Kalaburagi City",
  "Karwar (Uttara Kannada)",
  "Kodagu",
  "Kolar",
  "Koppal",
  "Mandya",
  "Mangaluru City",
  "Mysuru",
  "Mysuru City",
  "Raichur",
  "Ramanagara",
  "Shivamogga",
  "Tumakuru",
  "Udupi",
  "Vijayapura",
  "Vijayanagara",
  "Yadgir",
  "KSRP"
];

const POLICE_STATIONS = [
  'Lokayukta PS Bengaluru City 1',
  'Lokayukta PS Bengaluru City 2',
  'Lokayukta PS Bengaluru Rural',
  'Lokayukta PS Bagalkote',
  'Lokayukta PS Ballari',
  'Lokayukta PS Belagavi',
  'Lokayukta PS Bidar',
  'Lokayukta PS Chamarajanagar',
  'Lokayukta PS Chikkaballapura',
  'Lokayukta PS Chikkamagaluru',
  'Lokayukta PS Chitradurga',
  'Lokayukta PS Davanagere',
  'Lokayukta PS Dharwad',
  'Lokayukta PS Gadag',
  'Lokayukta PS Hassan',
  'Lokayukta PS Haveri',
  'Lokayukta PS Kalaburagi',
  'Lokayukta PS Karwar',
  'Lokayukta PS Kodagu',
  'Lokayukta PS Kolar',
  'Lokayukta PS Koppal',
  'Lokayukta PS Mandya',
  'Lokayukta PS Mangaluru',
  'Lokayukta PS Mysuru',
  'Lokayukta PS Raichur',
  'Lokayukta PS Ramanagara',
  'Lokayukta PS Shivamogga',
  'Lokayukta PS Tumakuru',
  'Lokayukta PS Udupi',
  'Lokayukta PS Vijayapura',
  'Lokayukta PS Vijayanagara',
  'Lokayukta PS Yadgir'
];

async function seedCategory(category, items) {
  let created = 0;
  let existing = 0;

  for (const name of items) {
    const found = await prisma.masterItem.findFirst({
      where: {
        category,
        name: { equals: name, mode: 'insensitive' }
      }
    });

    if (!found) {
      await prisma.masterItem.create({
        data: {
          category,
          name,
          isActive: true
        }
      });
      created++;
    } else {
      existing++;
    }
  }

  console.log(`[${category}] Created: ${created}, Already existed: ${existing}, Total: ${items.length}`);
}

async function main() {
  console.log('--- Seeding Working Masters & Police Stations ---');
  await seedCategory('workingDesignation', WORKING_DESIGNATIONS);
  await seedCategory('workingDistrict', WORKING_DISTRICTS);
  await seedCategory('policeStation', POLICE_STATIONS);

  // Clear Redis Cache
  try {
    if (redisClient && redisClient.isOpen) {
      await redisClient.del('master-items:workingDesignation');
      await redisClient.del('master-items:workingDistrict');
      await redisClient.del('master-items:policeStation');
      console.log('Cleared redis cache for workingDesignation, workingDistrict, and policeStation.');
    }
  } catch (err) {
    console.warn('Redis cache clear warning:', err.message);
  }

  console.log('✅ Seeding complete!');
}

main()
  .catch(err => {
    console.error('Seeding error:', err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());

