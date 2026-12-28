import type { MastersData } from './types'

export const SUPPLIER_CATEGORIES = [
  'Woven Fabric',
  'Knitted Fabric',
  'Packing Material',
  'Accessories',
  'Labels & Tags',
]

export const JOB_WORK_TYPES = [
  'Cutting',
  'Stitching',
  'Finishing',
  'Washing',
  'Printing',
  'Embroidery',
]

export const TRANSPORT_TYPES = ['Lorry', 'DCM', 'Trali', 'Auto']

export const FABRIC_TYPES = ['Woven', 'Knitted', 'More']
export const FABRIC_CATEGORIES = ['Cotton', 'Polyester', 'PC']
export const FABRIC_DESCRIPTIONS = [
  'Solid Plain',
  '2way Lycra',
  '4way Lycra',
  'Dobby',
  'Printed',
  'Checks',
  'Stripes',
]
export const FABRIC_PURCHASE_UNITS = ['kgs', 'mtr']
export const FABRIC_MODES = ['Open Roll', 'Tube Format', 'Lump Format']

/** Builds the initial Masters dataset seeded from the uploaded master sheet. */
export function buildInitialMasters(): MastersData {
  return {
    productConfig: {
      styleFields: [
        'Style Name',
        'Style No',
        'Fit',
        'Fabric Quality',
        'Fabric Type',
        'Fabric GSM',
        'Fabric Reed & Pick',
      ],
      categories: [
        {
          id: 'cat_mens',
          name: 'Mens Wear',
          types: ['Formal Shirts', 'Casual Shirts', 'Short Kurtha'],
        },
        {
          id: 'cat_sports',
          name: 'Sports Wear',
          types: [
            'Lowers',
            'Cargo Lower',
            'Baggy Cargo Lower',
            'Shorts',
            'Long Shorts',
            'Cargo Shorts',
            'Boxer Shorts',
          ],
        },
        {
          id: 'cat_boys',
          name: 'Boys Wear',
          types: ['Boys Shirts', 'Boys Jeans'],
        },
      ],
      sizes: [
        '20.22.24',
        '26.28.30',
        '32.34.36',
        '38.40.42',
        '44.46.48',
        'S.M.L.XL',
        '2XL.3XL.4XL.5XL',
      ],
    },
    suppliers: [],
    customers: [],
    jobUnits: [],
    transports: [],
    fabrics: [],
    boms: [
      {
        id: 'bom_shirts_seed',
        name: 'Shirts — Formal Shirt',
        styleName: '',
        styleNo: '',
        brand: '',
        productCategory: 'MENS WEAR',
        productType: 'FORMAL SHIRT',
        fabricType: 'COTTON',
        fabricRate: 0,
        materials: [
          { id: 'bs_m1', name: 'Collar & Cuff Fusing Cost', qty: 1, unit: 'set', rate: 0 },
          { id: 'bs_m2', name: 'Sewing Thread Cost', qty: 1, unit: 'pcs', rate: 0 },
          { id: 'bs_m3', name: 'Button Cost', qty: 11, unit: 'pcs', rate: 0 },
          { id: 'bs_m4', name: 'Main Label', qty: 1, unit: 'pcs', rate: 0 },
          { id: 'bs_m5', name: 'Pocket ID', qty: 1, unit: 'pcs', rate: 0 },
          { id: 'bs_m6', name: 'Button Patti Label', qty: 1, unit: 'pcs', rate: 0 },
          { id: 'bs_m7', name: 'Satin Ribbon', qty: 1, unit: 'pcs', rate: 0 },
          { id: 'bs_m8', name: 'Foam', qty: 1, unit: 'pcs', rate: 0 },
          { id: 'bs_m9', name: 'PVC Patti', qty: 1, unit: 'pcs', rate: 0 },
          { id: 'bs_m10', name: 'PVC Butterfly', qty: 1, unit: 'pcs', rate: 0 },
          { id: 'bs_m11', name: 'Paper Patti', qty: 1, unit: 'pcs', rate: 0 },
          { id: 'bs_m12', name: 'Ball Pins', qty: 5, unit: 'pcs', rate: 0 },
          { id: 'bs_m13', name: 'U Clips', qty: 3, unit: 'pcs', rate: 0 },
          { id: 'bs_m14', name: 'MRP Sticker', qty: 1, unit: 'pcs', rate: 0 },
          { id: 'bs_m15', name: 'MRP Tag', qty: 1, unit: 'pcs', rate: 0 },
          { id: 'bs_m16', name: 'Packing Cover', qty: 1, unit: 'pcs', rate: 0 },
          { id: 'bs_m17', name: 'Master Pouch', qty: 1, unit: 'pcs', rate: 0 },
        ],
        jobWorkCharges: [
          { id: 'bs_j1', name: 'Cutting', qty: 1, rate: 0 },
          { id: 'bs_j2', name: 'Stitching', qty: 1, rate: 0 },
          { id: 'bs_j3', name: 'Khaja & Button', qty: 1, rate: 0 },
          { id: 'bs_j4', name: 'Washing Charge', qty: 1, rate: 0 },
          { id: 'bs_j5', name: 'Embroidery', qty: 1, rate: 0 },
          { id: 'bs_j6', name: 'Printing Charge', qty: 1, rate: 0 },
          { id: 'bs_j7', name: 'Steam Iron', qty: 1, rate: 0 },
          { id: 'bs_j8', name: 'Finishing', qty: 1, rate: 0 },
          { id: 'bs_j9', name: 'Packing', qty: 1, rate: 0 },
        ],
        additionalCharges: [
          { id: 'bs_a1', name: 'Transport', qty: 1, rate: 0 },
          { id: 'bs_a2', name: 'Maintenance', qty: 1, rate: 0 },
          { id: 'bs_a3', name: 'Wastage', qty: 1, rate: 0 },
        ],
        sizePrices: [
          { id: 'bs_s1', sizeLabel: '20.22.24', fabAvg: 0 },
          { id: 'bs_s2', sizeLabel: '26.28.30', fabAvg: 0 },
          { id: 'bs_s3', sizeLabel: '32.34.36', fabAvg: 0 },
          { id: 'bs_s4', sizeLabel: '36.S M.L.XL', fabAvg: 0 },
          { id: 'bs_s5', sizeLabel: '2XL.3XL', fabAvg: 0 },
        ],
      },
      {
        id: 'bom_sports_seed',
        name: 'Sportswear — Lower (Torchbearer)',
        styleName: '',
        styleNo: '',
        brand: 'TORCHBEARER',
        productCategory: 'SPORTSWEAR',
        productType: 'LOWER',
        fabricType: '4way lycra',
        fabricRate: 0,
        materials: [
          { id: 'sp_m1', name: 'Main Label', qty: 1, unit: 'pcs', rate: 0.6 },
          { id: 'sp_m2', name: 'Wash Care Label', qty: 1, unit: 'pcs', rate: 0.5 },
          { id: 'sp_m3', name: 'Elastic', qty: 1, unit: 'pcs', rate: 5.5 },
          { id: 'sp_m4', name: 'Zip', qty: 2, unit: 'pcs', rate: 2.5 },
          { id: 'sp_m5', name: 'Dori', qty: 1, unit: 'pcs', rate: 2.0 },
          { id: 'sp_m6', name: 'Thread', qty: 1, unit: 'pcs', rate: 3.0 },
          { id: 'sp_m7', name: 'Logo', qty: 1, unit: 'pcs', rate: 0.8 },
          { id: 'sp_m8', name: 'Logo Text', qty: 1, unit: 'pcs', rate: 1.2 },
          { id: 'sp_m9', name: 'Inner Card', qty: 1, unit: 'pcs', rate: 1.0 },
          { id: 'sp_m10', name: 'MRP Sticker', qty: 1, unit: 'pcs', rate: 0.5 },
          { id: 'sp_m11', name: 'MRP Tag', qty: 1, unit: 'pcs', rate: 1.0 },
          { id: 'sp_m12', name: 'Packing Cover', qty: 1, unit: 'pcs', rate: 5.0 },
          { id: 'sp_m13', name: 'Master Box', qty: 1, unit: 'pcs', rate: 4.0 },
          { id: 'sp_m14', name: 'Gum Tape', qty: 1, unit: 'pcs', rate: 0.5 },
          { id: 'sp_m15', name: 'Packing Carton Cost', qty: 1, unit: 'pcs', rate: 2.0 },
        ],
        jobWorkCharges: [
          { id: 'sp_j1', name: 'Cutting', qty: 1, rate: 0 },
          { id: 'sp_j2', name: 'Stitching', qty: 1, rate: 0 },
        ],
        additionalCharges: [],
        sizePrices: [],
      },
    ],
  }
}

export function ensureMasters(masters?: MastersData): MastersData {
  if (!masters) return buildInitialMasters()
  const defaults = buildInitialMasters()
  return {
    productConfig: masters.productConfig ?? defaults.productConfig,
    suppliers: masters.suppliers ?? [],
    customers: masters.customers ?? [],
    jobUnits: masters.jobUnits ?? [],
    transports: masters.transports ?? [],
    fabrics: masters.fabrics ?? [],
    boms: masters.boms ?? defaults.boms,
    purchaseOrders: masters.purchaseOrders ?? [],
  }
}
