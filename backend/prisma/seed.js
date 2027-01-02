"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
const client_1 = require("@prisma/client");
const bcrypt = __importStar(require("bcryptjs"));
const prisma = new client_1.PrismaClient();
const INITIAL_MODULES = [
    {
        code: 'DASHBOARD',
        name: 'Dashboard',
        description: 'Owner/Admin operational dashboard',
        sortOrder: 1,
    },
    {
        code: 'INWARD',
        name: 'Fabric Inward',
        description: 'Supplier inward bills, fabrics, and pieces',
        sortOrder: 2,
    },
    {
        code: 'PRODUCT_MASTER',
        name: 'Product Master',
        description: 'Style catalog, size groups, BOM & charge templates',
        sortOrder: 3,
    },
    {
        code: 'FABRIC_MASTER',
        name: 'Fabric Master (Stock)',
        description: 'Fabric stock balances and raw materials catalog',
        sortOrder: 4,
    },
    {
        code: 'PRODUCTION',
        name: 'Production',
        description: 'Production orders, job cards, stage routing & checks',
        sortOrder: 5,
    },
    {
        code: 'JOB_WORKERS',
        name: 'Job Workers',
        description: 'Outsourced job-work tracking and receipts',
        sortOrder: 6,
    },
    {
        code: 'FINISHED_GOODS',
        name: 'Finished Goods',
        description: 'Packed, dispatched, and in-hand garment inventory',
        sortOrder: 7,
    },
    {
        code: 'COSTING',
        name: 'Costing',
        description: 'Production costing breakdowns and financial metrics',
        sortOrder: 8,
    },
    {
        code: 'EMPLOYEES',
        name: 'Employee Management',
        description: 'Create employee profiles, credentials, and stage assignments',
        sortOrder: 9,
    },
    {
        code: 'PRINT_SLIPS',
        name: 'Print & Size Slips',
        description: 'Printable registers, packing slips, job cards, and size slips',
        sortOrder: 10,
    },
];
const INITIAL_STAGES = [
    { code: 'CUTTING', name: 'Cutting Master', shortName: 'Cutting', sortOrder: 1 },
    { code: 'STITCHING', name: 'Stitching Unit', shortName: 'Stitching', sortOrder: 2 },
    { code: 'PRINTING', name: 'Printing Unit', shortName: 'Printing', sortOrder: 3 },
    { code: 'EMBROIDERY', name: 'Embroidery Unit', shortName: 'Embroidery', sortOrder: 4 },
    { code: 'WASHING', name: 'Washing Unit', shortName: 'Washing', sortOrder: 5 },
    { code: 'CHECKING', name: 'Checking Unit', shortName: 'Checking', sortOrder: 6 },
    { code: 'STEAM_IRON', name: 'Steam Iron Unit', shortName: 'Steam Iron', sortOrder: 7 },
    { code: 'PACKING', name: 'Packing Unit', shortName: 'Packing', sortOrder: 8 },
    { code: 'DISPATCH', name: 'Dispatching Unit', shortName: 'Dispatching', sortOrder: 9 },
];
async function main() {
    for (const mod of INITIAL_MODULES) {
        await prisma.systemModule.upsert({
            where: { code: mod.code },
            update: {
                name: mod.name,
                description: mod.description,
                sortOrder: mod.sortOrder,
                isAssignableToAdmin: true,
                isActive: true,
            },
            create: {
                code: mod.code,
                name: mod.name,
                description: mod.description,
                sortOrder: mod.sortOrder,
                isAssignableToAdmin: true,
                isActive: true,
            },
        });
    }
    for (const stage of INITIAL_STAGES) {
        await prisma.manufacturingStage.upsert({
            where: { code: stage.code },
            update: {
                name: stage.name,
                shortName: stage.shortName,
                sortOrder: stage.sortOrder,
                isActive: true,
            },
            create: {
                code: stage.code,
                name: stage.name,
                shortName: stage.shortName,
                sortOrder: stage.sortOrder,
                isActive: true,
            },
        });
    }
    const username = (process.env.SUPER_ADMIN_USERNAME || 'superadmin').trim().toLowerCase();
    const fullName = (process.env.SUPER_ADMIN_FULL_NAME || 'Super Admin').trim();
    const password = process.env.SUPER_ADMIN_PASSWORD;
    if (!password || password.length < 8) {
        console.warn('Skipping SUPER_ADMIN seed: SUPER_ADMIN_PASSWORD not set or under 8 characters.');
        return;
    }
    const existing = await prisma.user.findUnique({ where: { username } });
    if (!existing) {
        const passwordHash = await bcrypt.hash(password, 12);
        await prisma.user.create({
            data: {
                username,
                fullName,
                passwordHash,
                role: client_1.UserRole.SUPER_ADMIN,
                isActive: true,
                mustChangePassword: false,
            },
        });
        console.log(`Seeded initial SUPER_ADMIN account: ${username}`);
    }
    else {
        console.log(`SUPER_ADMIN account already exists: ${username}`);
    }
}
main()
    .catch((error) => {
    console.error('Seed failed:', error);
    process.exitCode = 1;
})
    .finally(async () => {
    await prisma.$disconnect();
});
//# sourceMappingURL=seed.js.map