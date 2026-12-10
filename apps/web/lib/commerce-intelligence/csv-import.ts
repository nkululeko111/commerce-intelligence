export type CsvProductField =
  | 'name'
  | 'sku'
  | 'category'
  | 'description'
  | 'brand'
  | 'costPrice'
  | 'sellingPrice'
  | 'currency'
  | 'supplier'
  | 'productUrl'
  | 'imageUrl'
  | 'specifications';

export type CsvMapping = Record<string, CsvProductField | ''>;

export type CsvProductRow = {
  rowNumber: number;
  name: string;
  sku: string | null;
  category: string | null;
  description: string | null;
  brand: string | null;
  costPrice: number | null;
  sellingPrice: number | null;
  currency: string;
  supplier: string | null;
  productUrl: string | null;
  imageUrl: string | null;
  specifications: Record<string, unknown>;
};

export type CsvInvalidRow = {
  rowNumber: number;
  values: Record<string, string>;
  errors: string[];
};

export type CsvImportPreview = {
  headers: string[];
  validRows: CsvProductRow[];
  invalidRows: CsvInvalidRow[];
};

export function parseCsv(text: string) {
  const input = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  let closedQuote = false;

  const pushField = () => {
    row.push(field);
    field = '';
    closedQuote = false;
  };
  const pushRow = () => {
    pushField();
    rows.push(row);
    row = [];
  };

  for (let index = 0; index < input.length; index += 1) {
    const character = input[index];
    if (quoted) {
      if (character === '"') {
        if (input[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          quoted = false;
          closedQuote = true;
        }
      } else {
        field += character;
      }
      continue;
    }
    if (character === '"' && field.length === 0 && !closedQuote) {
      quoted = true;
    } else if (character === ',' && !quoted) {
      pushField();
    } else if ((character === '\n' || character === '\r') && !quoted) {
      if (character === '\r' && input[index + 1] === '\n') index += 1;
      pushRow();
    } else {
      field += character;
    }
  }
  if (field.length > 0 || row.length > 0 || closedQuote) pushRow();

  const nonEmptyRows = rows.filter((item) => item.some((value) => value.trim().length > 0));
  if (nonEmptyRows.length === 0) throw new Error('The CSV file is empty.');
  const headers = nonEmptyRows[0].map((header) => header.trim());
  if (headers.some((header) => !header)) {
    throw new Error('Every CSV column needs a header.');
  }
  if (new Set(headers.map((header) => header.toLowerCase())).size !== headers.length) {
    throw new Error('CSV headers must be unique.');
  }
  const dataRows = nonEmptyRows.slice(1).map((values, index) => {
    const result: Record<string, string> = {};
    headers.forEach((header, headerIndex) => {
      result[header] = (values[headerIndex] ?? '').trim();
    });
    return { rowNumber: index + 2, values: result };
  });
  return { headers, rows: dataRows };
}

export function autoMapCsvHeaders(headers: string[]): CsvMapping {
  const aliases: Record<CsvProductField, string[]> = {
    name: ['name', 'product name', 'product'],
    sku: ['sku', 'product sku', 'item sku'],
    category: ['category', 'product category'],
    description: ['description', 'product description'],
    brand: ['brand', 'brand name'],
    costPrice: ['cost price', 'cost', 'supplier cost', 'unit cost'],
    sellingPrice: ['selling price', 'price', 'retail price', 'rrp'],
    currency: ['currency', 'currency code'],
    supplier: ['supplier', 'supplier name'],
    productUrl: ['product url', 'product link', 'source url'],
    imageUrl: ['image url', 'image link', 'photo url'],
    specifications: ['specifications', 'specs', 'attributes'],
  };
  const mapping: CsvMapping = {};
  for (const header of headers) {
    const normalized = header.trim().toLowerCase();
    const field = (Object.entries(aliases) as Array<[CsvProductField, string[]]>).find(
      ([, names]) => names.includes(normalized),
    )?.[0];
    mapping[header] = field || '';
  }
  return mapping;
}

function validHttpUrl(value: string) {
  if (!value) return true;
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password;
  } catch {
    return false;
  }
}

function parseNumber(value: string) {
  if (!value) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function validateCsvImport(
  rows: Array<{ rowNumber: number; values: Record<string, string> }>,
  mapping: CsvMapping,
): CsvImportPreview {
  const mappedFields = Object.values(mapping);
  if (!mappedFields.includes('name')) {
    throw new Error('Map one CSV column to Product name.');
  }
  const validRows: CsvProductRow[] = [];
  const invalidRows: CsvInvalidRow[] = [];
  const headers = Object.keys(mapping);

  for (const row of rows) {
    const get = (field: CsvProductField) => {
      const header = headers.find((item) => mapping[item] === field);
      return header ? row.values[header] || '' : '';
    };
    const errors: string[] = [];
    const name = get('name');
    const sku = get('sku');
    const category = get('category');
    const description = get('description');
    const brand = get('brand');
    const costPriceText = get('costPrice');
    const sellingPriceText = get('sellingPrice');
    const currencyText = get('currency');
    const supplier = get('supplier');
    const productUrl = get('productUrl');
    const imageUrl = get('imageUrl');
    const specificationsText = get('specifications');

    if (!name) errors.push('Product name is required.');
    if (name.length > 240) errors.push('Product name exceeds 240 characters.');
    if (sku.length > 120) errors.push('SKU exceeds 120 characters.');
    if (category.length > 120) errors.push('Category exceeds 120 characters.');
    if (description.length > 4000) errors.push('Description exceeds 4000 characters.');
    if (brand.length > 240) errors.push('Brand exceeds 240 characters.');
    if (supplier.length > 240) errors.push('Supplier exceeds 240 characters.');
    if (productUrl.length > 2000 || !validHttpUrl(productUrl))
      errors.push('Product URL must be a valid HTTP or HTTPS URL.');
    if (imageUrl.length > 2000 || !validHttpUrl(imageUrl))
      errors.push('Image URL must be a valid HTTP or HTTPS URL.');

    const costPrice = parseNumber(costPriceText);
    const sellingPrice = parseNumber(sellingPriceText);
    if (costPriceText && (costPrice === null || costPrice < 0))
      errors.push('Cost price must be a non-negative number.');
    if (sellingPriceText && (sellingPrice === null || sellingPrice < 0))
      errors.push('Selling price must be a non-negative number.');
    const currency = (currencyText || 'ZAR').toUpperCase();
    if (!/^[A-Z]{3}$/.test(currency)) errors.push('Currency must be a three-letter code.');

    let specifications: Record<string, unknown> = {};
    if (specificationsText) {
      try {
        const parsed: unknown = JSON.parse(specificationsText);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          errors.push('Specifications must be a JSON object.');
        } else {
          specifications = parsed as Record<string, unknown>;
        }
      } catch {
        errors.push('Specifications must contain valid JSON.');
      }
    }
    if (sku) specifications.sku = sku;
    if (brand) specifications.brand = brand;
    if (supplier) specifications.supplier = supplier;

    if (errors.length > 0) {
      invalidRows.push({ rowNumber: row.rowNumber, values: row.values, errors });
    } else {
      validRows.push({
        rowNumber: row.rowNumber,
        name,
        sku: sku || null,
        category: category || null,
        description: description || null,
        brand: brand || null,
        costPrice,
        sellingPrice,
        currency,
        supplier: supplier || null,
        productUrl: productUrl || null,
        imageUrl: imageUrl || null,
        specifications,
      });
    }
  }
  return { headers, validRows, invalidRows };
}
