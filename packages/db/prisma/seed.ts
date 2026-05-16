import { PrismaClient, LinenType, type Prisma } from '@prisma/client';

const prisma = new PrismaClient();

type KitEntry = { linenType: LinenType; quantity: number };

type ApartmentSeed = {
  id: string;
  name: string;
  address: string;
  zone: string;
  maxGuests: number;
  hostId: string;
  cleanerNotes?: string;
  kit: KitEntry[];
};

async function main() {
  console.log('Seeding hosts...');

  const hostBarbato = await prisma.host.upsert({
    where: { id: 'host-barbato' },
    update: {
      name: 'Andrea Barbato',
      email: 'andreabarbato2222@gmail.com',
      phone: '3355783204',
    },
    create: {
      id: 'host-barbato',
      name: 'Andrea Barbato',
      email: 'andreabarbato2222@gmail.com',
      phone: '3355783204',
    },
  });

  const hostCarazzali = await prisma.host.upsert({
    where: { id: 'host-carazzali' },
    update: {
      name: 'Andrea Carazzali',
      email: 'a.carrazzali@publilinkadv.it',
      phone: '3932297362',
    },
    create: {
      id: 'host-carazzali',
      name: 'Andrea Carazzali',
      email: 'a.carrazzali@publilinkadv.it',
      phone: '3932297362',
    },
  });

  const hostBsuper = await prisma.host.upsert({
    where: { id: 'host-bsuper' },
    update: { name: 'BSUPER SRL' },
    create: { id: 'host-bsuper', name: 'BSUPER SRL' },
  });

  const apartments: ApartmentSeed[] = [
    {
      id: 'apt-ripa-navigli',
      name: 'Ripa di Porta Ticinese 7 — camera navigli',
      address: 'Ripa di Porta Ticinese 7, 20143 Milano',
      zone: 'Navigli',
      maxGuests: 2,
      hostId: hostBarbato.id,
      kit: [
        { linenType: LinenType.LENZUOLO_MATRIMONIALE, quantity: 2 },
        { linenType: LinenType.FEDERA, quantity: 2 },
        { linenType: LinenType.COPRIPIUMINO_MATRIMONIALE, quantity: 1 },
        { linenType: LinenType.ASCIUGAMANO_DOCCIA, quantity: 2 },
        { linenType: LinenType.ASCIUGAMANO_VISO, quantity: 2 },
        { linenType: LinenType.ASCIUGAMANO_BIDET, quantity: 2 },
        { linenType: LinenType.SCENDIBAGNO, quantity: 1 },
      ],
    },
    {
      id: 'apt-ripa-interna',
      name: 'Ripa di Porta Ticinese 7 — camera interna',
      address: 'Ripa di Porta Ticinese 7, 20143 Milano',
      zone: 'Navigli',
      maxGuests: 2,
      hostId: hostBarbato.id,
      kit: [
        { linenType: LinenType.LENZUOLO_MATRIMONIALE, quantity: 2 },
        { linenType: LinenType.FEDERA, quantity: 2 },
        { linenType: LinenType.COPRIPIUMINO_MATRIMONIALE, quantity: 1 },
        { linenType: LinenType.ASCIUGAMANO_DOCCIA, quantity: 2 },
        { linenType: LinenType.ASCIUGAMANO_VISO, quantity: 2 },
        { linenType: LinenType.ASCIUGAMANO_BIDET, quantity: 2 },
        { linenType: LinenType.SCENDIBAGNO, quantity: 1 },
      ],
    },
    {
      id: 'apt-cenisio-51',
      name: 'Via Cenisio 51',
      address: 'Via Cenisio 51, 20154 Milano',
      zone: 'Sempione',
      maxGuests: 4,
      hostId: hostCarazzali.id,
      cleanerNotes: '2 rotoli di carta igienica a check out',
      kit: [
        { linenType: LinenType.LENZUOLO_MATRIMONIALE, quantity: 2 },
        { linenType: LinenType.LENZUOLO_FRANCESE, quantity: 2 },
        { linenType: LinenType.FEDERA, quantity: 4 },
        { linenType: LinenType.COPRIPIUMINO_MATRIMONIALE, quantity: 1 },
        { linenType: LinenType.COPRIPIUMINO_SINGOLO, quantity: 1 },
        { linenType: LinenType.ASCIUGAMANO_DOCCIA, quantity: 4 },
        { linenType: LinenType.ASCIUGAMANO_VISO, quantity: 4 },
        { linenType: LinenType.ASCIUGAMANO_BIDET, quantity: 4 },
        { linenType: LinenType.SCENDIBAGNO, quantity: 1 },
        { linenType: LinenType.TORCIONE_CUCINA, quantity: 1 },
      ],
    },
    {
      id: 'apt-alessi-13',
      name: 'Via Alessi 13',
      address: 'Via Alessi 13, 20123 Milano',
      zone: 'Navigli',
      maxGuests: 2,
      hostId: hostBsuper.id,
      kit: [
        { linenType: LinenType.LENZUOLO_MATRIMONIALE, quantity: 2 },
        { linenType: LinenType.FEDERA, quantity: 2 },
        { linenType: LinenType.COPRIPIUMINO_MATRIMONIALE, quantity: 1 },
        { linenType: LinenType.ASCIUGAMANO_DOCCIA, quantity: 2 },
        { linenType: LinenType.ASCIUGAMANO_VISO, quantity: 2 },
        { linenType: LinenType.ASCIUGAMANO_BIDET, quantity: 2 },
        { linenType: LinenType.SCENDIBAGNO, quantity: 1 },
        { linenType: LinenType.TORCIONE_CUCINA, quantity: 1 },
      ],
    },
    {
      id: 'apt-padova-51',
      name: 'Via Padova 51',
      address: 'Via Padova 51, 20131 Milano',
      zone: 'Padova',
      maxGuests: 4,
      hostId: hostBsuper.id,
      kit: [
        { linenType: LinenType.LENZUOLO_MATRIMONIALE, quantity: 4 },
        { linenType: LinenType.FEDERA, quantity: 4 },
        { linenType: LinenType.COPRIPIUMINO_MATRIMONIALE, quantity: 2 },
        { linenType: LinenType.ASCIUGAMANO_DOCCIA, quantity: 4 },
        { linenType: LinenType.ASCIUGAMANO_VISO, quantity: 4 },
        { linenType: LinenType.ASCIUGAMANO_BIDET, quantity: 4 },
        { linenType: LinenType.SCENDIBAGNO, quantity: 2 },
        { linenType: LinenType.TORCIONE_CUCINA, quantity: 1 },
      ],
    },
  ];

  console.log(`Seeding ${apartments.length} apartments with kit + stock...`);

  for (const seed of apartments) {
    const aptData: Prisma.ApartmentUncheckedCreateInput = {
      id: seed.id,
      name: seed.name,
      address: seed.address,
      zone: seed.zone,
      maxGuests: seed.maxGuests,
      hostId: seed.hostId,
      cleanerNotes: seed.cleanerNotes,
    };

    await prisma.apartment.upsert({
      where: { id: seed.id },
      update: {
        name: seed.name,
        address: seed.address,
        zone: seed.zone,
        maxGuests: seed.maxGuests,
        hostId: seed.hostId,
        cleanerNotes: seed.cleanerNotes ?? null,
      },
      create: aptData,
    });

    for (const item of seed.kit) {
      await prisma.kitItem.upsert({
        where: {
          apartmentId_linenType: {
            apartmentId: seed.id,
            linenType: item.linenType,
          },
        },
        update: { quantity: item.quantity },
        create: {
          apartmentId: seed.id,
          linenType: item.linenType,
          quantity: item.quantity,
        },
      });

      // Stock iniziale = kit; non sovrascrive lo stock già presente nei run successivi.
      await prisma.linenStock.upsert({
        where: {
          apartmentId_linenType: {
            apartmentId: seed.id,
            linenType: item.linenType,
          },
        },
        update: {},
        create: {
          apartmentId: seed.id,
          linenType: item.linenType,
          quantity: item.quantity,
        },
      });
    }
  }

  console.log('Seeding cleaners...');

  await prisma.cleaner.upsert({
    where: { phone: '+393331111111' },
    update: { name: 'Marco Rossi', active: true },
    create: { name: 'Marco Rossi', phone: '+393331111111' },
  });

  await prisma.cleaner.upsert({
    where: { phone: '+393332222222' },
    update: { name: 'Giuseppe Bianchi', active: true },
    create: { name: 'Giuseppe Bianchi', phone: '+393332222222' },
  });

  const [hostCount, aptCount, kitCount, stockCount, cleanerCount] = await Promise.all([
    prisma.host.count(),
    prisma.apartment.count(),
    prisma.kitItem.count(),
    prisma.linenStock.count(),
    prisma.cleaner.count(),
  ]);

  console.log('Seed complete:');
  console.log(`  hosts:      ${hostCount}`);
  console.log(`  apartments: ${aptCount}`);
  console.log(`  kit items:  ${kitCount}`);
  console.log(`  stock rows: ${stockCount}`);
  console.log(`  cleaners:   ${cleanerCount}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
