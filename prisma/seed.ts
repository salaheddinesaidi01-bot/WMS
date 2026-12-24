import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  const passwordHash = await bcrypt.hash("admin123", 12);

  // 1. Utilisateurs de démonstration (Admin, Confirmatrice, Préparateur)
  const owner = await prisma.user.upsert({
    where: { email: "admin@cod-erp.dz" },
    update: {},
    create: {
      email: "admin@cod-erp.dz",
      name: "Amine Khelifi",
      phone: "0550 12 34 56",
      passwordHash,
    },
  });

  const agent = await prisma.user.upsert({
    where: { email: "sara@cod-erp.dz" },
    update: {},
    create: {
      email: "sara@cod-erp.dz",
      name: "Sara Benali",
      phone: "0551 22 33 44",
      passwordHash,
    },
  });

  const prep = await prisma.user.upsert({
    where: { email: "karim@cod-erp.dz" },
    update: {},
    create: {
      email: "karim@cod-erp.dz",
      name: "Karim Mansouri",
      phone: "0552 33 44 55",
      passwordHash,
    },
  });

  // 2. Workspace principal multi-tenant
  const existingWs = await prisma.workspace.findUnique({
    where: { slug: "atlas-ecommerce-dz" },
  });

  if (existingWs) {
    console.log("Seed déjà présent (atlas-ecommerce-dz).");
    return;
  }

  const ws = await prisma.workspace.create({
    data: {
      name: "Atlas E-Commerce DZ",
      slug: "atlas-ecommerce-dz",
      storeName: "Atlas Boutique",
      currency: "DZD",
      phone: "0550 12 34 56",
      email: "contact@atlas-boutique.dz",
      address: "Bab Ezzouar, Alger",
      defaultShippingFee: 600,
    },
  });

  await prisma.membership.createMany({
    data: [
      { workspaceId: ws.id, userId: owner.id, role: "OWNER" },
      { workspaceId: ws.id, userId: agent.id, role: "CONFIRMATRICE" },
      { workspaceId: ws.id, userId: prep.id, role: "PREPARATEUR" },
    ],
  });

  // 3. Entrepôts
  const whAlger = await prisma.warehouse.create({
    data: {
      workspaceId: ws.id,
      name: "Dépôt Alger Centre",
      wilaya: "Alger",
      isDefault: true,
    },
  });

  const whOran = await prisma.warehouse.create({
    data: {
      workspaceId: ws.id,
      name: "Dépôt Oran Ouest",
      wilaya: "Oran",
      isDefault: false,
    },
  });

  // 4. Transporteurs & Intégrations
  await prisma.courierConfig.createMany({
    data: [
      {
        workspaceId: ws.id,
        provider: "YALIDINE",
        label: "Yalidine Express",
        isActive: true,
      },
      {
        workspaceId: ws.id,
        provider: "ZREXPRESS",
        label: "ZR Express",
        isActive: true,
      },
    ],
  });

  await prisma.integrationConfig.createMany({
    data: [
      {
        workspaceId: ws.id,
        channel: "SHOPIFY",
        name: "Boutique Shopify Principale",
        storeUrl: "atlas-boutique.myshopify.com",
        webhookSecret: "whsec_atlas_demo_2026",
        isActive: true,
        lastSyncAt: new Date(),
      },
      {
        workspaceId: ws.id,
        channel: "GOOGLE_SHEETS",
        name: "Sheet Campagnes Facebook Ads",
        storeUrl: "https://docs.google.com/spreadsheets/d/demo",
        isActive: true,
        lastSyncAt: new Date(),
      },
    ],
  });

  // 5. Catalogue Produits + Stock par entrepôt
  const p1 = await prisma.product.create({
    data: {
      workspaceId: ws.id,
      sku: "WATCH-PRO-01",
      name: "Montre Connectée AMOLED Pro",
      category: "Électronique",
      costPrice: 3800,
      salePrice: 6900,
      alertLevel: 10,
    },
  });
  const p2 = await prisma.product.create({
    data: {
      workspaceId: ws.id,
      sku: "AIR-PODS-X2",
      name: "Écouteurs Sans Fil ANC",
      category: "Audio",
      costPrice: 2100,
      salePrice: 4200,
      alertLevel: 15,
    },
  });
  const p3 = await prisma.product.create({
    data: {
      workspaceId: ws.id,
      sku: "MASS-GUN-03",
      name: "Pistolet de Massage Sport",
      category: "Bien-être",
      costPrice: 4400,
      salePrice: 7900,
      alertLevel: 8,
    },
  });
  const p4 = await prisma.product.create({
    data: {
      workspaceId: ws.id,
      sku: "LED-STRIP-5M",
      name: "Ruban LED RGB 5m WiFi",
      category: "Maison",
      costPrice: 1200,
      salePrice: 2600,
      alertLevel: 12,
    },
  });

  await prisma.warehouseStock.createMany({
    data: [
      { warehouseId: whAlger.id, productId: p1.id, quantityAvailable: 42, quantityReserved: 2 },
      { warehouseId: whAlger.id, productId: p2.id, quantityAvailable: 8, quantityReserved: 1 },
      { warehouseId: whAlger.id, productId: p3.id, quantityAvailable: 5, quantityReserved: 0 },
      { warehouseId: whAlger.id, productId: p4.id, quantityAvailable: 30, quantityReserved: 0 },
      { warehouseId: whOran.id, productId: p1.id, quantityAvailable: 12, quantityReserved: 0 },
    ],
  });

  // 6. Commandes COD réalistes (New, Callback, Confirmed, Shipped, Delivered)
  await prisma.orderSequence.create({
    data: { workspaceId: ws.id, year: 2026, lastNumber: 5 },
  });

  const o1 = await prisma.order.create({
    data: {
      workspaceId: ws.id,
      orderNumber: "CMD-2026-0001",
      source: "SHOPIFY",
      status: "NEW",
      customerName: "Yacine Brahimi",
      customerPhone: "0554 88 12 90",
      wilayaCode: "16",
      wilayaName: "Alger",
      commune: "Hydra",
      address: "Rue des Frères Bouadou",
      subtotal: 6900,
      shippingFee: 500,
      totalCOD: 7400,
      warehouseId: whAlger.id,
      suggestedCourier: "YALIDINE",
      items: {
        create: [
          { productId: p1.id, title: p1.name, quantity: 1, unitPrice: 6900, totalLine: 6900 },
        ],
      },
    },
  });

  const o2 = await prisma.order.create({
    data: {
      workspaceId: ws.id,
      orderNumber: "CMD-2026-0002",
      source: "GOOGLE_SHEETS",
      status: "CALLBACK",
      customerName: "Meriem Boudiaf",
      customerPhone: "0662 41 09 87",
      wilayaCode: "31",
      wilayaName: "Oran",
      commune: "Bir El Djir",
      address: "Cité USTO",
      subtotal: 4200,
      shippingFee: 600,
      totalCOD: 4800,
      warehouseId: whOran.id,
      suggestedCourier: "ZREXPRESS",
      items: {
        create: [
          { productId: p2.id, title: p2.name, quantity: 1, unitPrice: 4200, totalLine: 4200 },
        ],
      },
      callAttempts: {
        create: [
          {
            agentId: agent.id,
            outcome: "NO_ANSWER",
            note: "Sonnerie sans réponse, rappeler à 17h.",
          },
        ],
      },
    },
  });

  const o3 = await prisma.order.create({
    data: {
      workspaceId: ws.id,
      orderNumber: "CMD-2026-0003",
      source: "SHOPIFY",
      status: "CONFIRMED",
      customerName: "Sofiane Haddad",
      customerPhone: "0771 30 45 12",
      wilayaCode: "19",
      wilayaName: "Sétif",
      commune: "Sétif Centre",
      address: "Avenue de l'ALN",
      subtotal: 13800,
      shippingFee: 700,
      totalCOD: 14500,
      warehouseId: whAlger.id,
      suggestedCourier: "YALIDINE",
      stockReserved: true,
      confirmedAt: new Date(),
      items: {
        create: [
          { productId: p1.id, title: p1.name, quantity: 2, unitPrice: 6900, totalLine: 13800 },
        ],
      },
      callAttempts: {
        create: [
          {
            agentId: agent.id,
            outcome: "ANSWERED_CONFIRMED",
            note: "Client confirmé, livraison à domicile souhaitée.",
          },
        ],
      },
    },
  });

  const o4 = await prisma.order.create({
    data: {
      workspaceId: ws.id,
      orderNumber: "CMD-2026-0004",
      source: "YOUCAN",
      status: "SHIPPED",
      customerName: "Nabil Cherif",
      customerPhone: "0559 77 65 32",
      wilayaCode: "25",
      wilayaName: "Constantine",
      commune: "Ali Mendjeli",
      address: "UV 07",
      subtotal: 4200,
      shippingFee: 700,
      totalCOD: 4900,
      warehouseId: whAlger.id,
      suggestedCourier: "ZREXPRESS",
      stockReserved: true,
      confirmedAt: new Date(),
      shippedAt: new Date(),
      items: {
        create: [
          { productId: p2.id, title: p2.name, quantity: 1, unitPrice: 4200, totalLine: 4200 },
        ],
      },
    },
  });

  const s4 = await prisma.shipment.create({
    data: {
      workspaceId: ws.id,
      orderId: o4.id,
      provider: "ZREXPRESS",
      trackingNumber: "ZR-25-994812",
      status: "IN_TRANSIT",
      codAmount: 4900,
      shippingCost: 700,
    },
  });

  const o5 = await prisma.order.create({
    data: {
      workspaceId: ws.id,
      orderNumber: "CMD-2026-0005",
      source: "MANUAL",
      status: "DELIVERED",
      customerName: "Lina Meziane",
      customerPhone: "0553 19 82 40",
      wilayaCode: "09",
      wilayaName: "Blida",
      commune: "Blida",
      address: "Boulevard Larbi Tebessi",
      subtotal: 7900,
      shippingFee: 500,
      totalCOD: 8400,
      warehouseId: whAlger.id,
      suggestedCourier: "YALIDINE",
      stockReserved: false,
      stockDeducted: true,
      confirmedAt: new Date(),
      shippedAt: new Date(),
      deliveredAt: new Date(),
      items: {
        create: [
          { productId: p3.id, title: p3.name, quantity: 1, unitPrice: 7900, totalLine: 7900 },
        ],
      },
    },
  });

  const s5 = await prisma.shipment.create({
    data: {
      workspaceId: ws.id,
      orderId: o5.id,
      provider: "YALIDINE",
      trackingNumber: "YAL-09-482105",
      status: "DELIVERED",
      codAmount: 8400,
      shippingCost: 500,
      reconciled: true,
    },
  });

  // 7. Écritures financières COD (DZD)
  await prisma.codLedgerEntry.createMany({
    data: [
      {
        workspaceId: ws.id,
        orderId: o4.id,
        shipmentId: s4.id,
        type: "EXPECTED_COD",
        direction: "CREDIT",
        amount: 4900,
        note: "COD attendu chez ZR Express (CMD-2026-0004)",
      },
      {
        workspaceId: ws.id,
        orderId: o5.id,
        shipmentId: s5.id,
        type: "COURIER_REMITTANCE",
        direction: "CREDIT",
        amount: 8400,
        note: "Encaissement Yalidine reçu (CMD-2026-0005)",
      },
      {
        workspaceId: ws.id,
        orderId: o5.id,
        shipmentId: s5.id,
        type: "SHIPPING_FEE",
        direction: "DEBIT",
        amount: 500,
        note: "Frais livraison Yalidine (CMD-2026-0005)",
      },
      {
        workspaceId: ws.id,
        orderId: o5.id,
        type: "PRODUCT_COST",
        direction: "DEBIT",
        amount: 4400,
        note: "Coût achat marchandise (CMD-2026-0005)",
      },
    ],
  });

  await prisma.auditLog.createMany({
    data: [
      {
        workspaceId: ws.id,
        userId: agent.id,
        action: "ORDER_CONFIRMED",
        entityType: "Order",
        entityId: o3.id,
        afterData: { orderNumber: o3.orderNumber, status: "CONFIRMED" },
      },
      {
        workspaceId: ws.id,
        userId: prep.id,
        action: "SHIPMENT_CREATED",
        entityType: "Shipment",
        entityId: s4.id,
        afterData: { trackingNumber: s4.trackingNumber, provider: "ZREXPRESS" },
      },
    ],
  });

  // Référence utilisée pour éviter avertissement variable inutilisée
  void o1;
  void o2;

  console.log("Seed SaaS E-Commerce COD terminé : Atlas E-Commerce DZ prêt.");
}

main()
  .catch((error) => {
    console.error("Erreur seed :", error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
