import { injectable } from 'tsyringe';
import fs from 'fs';
import { GoogleGenAI } from '@google/genai';
import { AppError } from '../../../middlewares/error.middleware';
import * as beersDb from '../../../services/db/beers/beers.db';
import { GeminiResult, NormalizedBeer, SearchResponse, SearchSource } from '../beers.model';

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY ?? '' });

/**
 * Clean beer name by removing style descriptors from beginning and end.
 * Examples:
 *   "Avery Certation Equestris Sour BA" -> "Avery Certation Equestris"
 *   "IPA Sierra Nevada Pale Ale" -> "Sierra Nevada Pale Ale"
 *   "Guinness Draught - Stout - Irish Dry" -> "Guinness Draught"
 *   "Barrel Aged Imperial Stout Special Reserve" -> "Special Reserve"
 */
const cleanBeerName = (name: string): string => {
  let cleaned = name.trim();
  
  // Common style keywords and abbreviations to remove
  // IMPORTANT: Longer phrases first, so "American IPA" matches before "American" or "IPA" alone
  const styleKeywords = [
    // Multi-word style combinations (longest first)
    'Barrel Aged Imperial Stout', 'Bourbon Barrel Aged Stout', 'Oak Aged Imperial Stout',
    'Double Barrel Aged', 'Triple Barrel Aged',
    'New England IPA', 'West Coast IPA', 'East Coast IPA',
    'American IPA', 'English IPA', 'Belgian IPA', 'Session IPA',
    'American Pale Ale', 'English Pale Ale', 'Belgian Pale Ale',
    'American Stout', 'Russian Imperial Stout', 'Imperial Stout', 'Milk Stout', 'Oatmeal Stout',
    'American Lager', 'Czech Lager', 'Imperial Lager',
    'American Porter', 'English Porter', 'Baltic Porter',
    'Imperial Porter', 'Robust Porter',
    'American Amber', 'American Brown', 'American Wheat',
    'German Pilsner', 'Czech Pilsner', 'Bohemian Pilsner',
    'Hazy IPA', 'Juicy IPA', 'Milkshake IPA',
    'Double IPA', 'Triple IPA', 'Imperial IPA',
    'Barrel Aged Stout', 'Barrel Aged Porter', 'Barrel Aged Barleywine',
    'Berliner Weisse', 'Berliner Weiss',
    'Belgian Dubbel', 'Belgian Tripel', 'Belgian Quad', 'Belgian Strong Ale',
    'Imperial Saison', 'Farmhouse Ale',
    'Extra Special Bitter', 'English Bitter',
    'India Pale Ale',
    
    // Base styles and abbreviations
    'NEIPA', 'WCIPA', 'IPA', 'DIPA', 'TIPA', 'IIPA', 'APA', 'EPA',
    'ESB', 'RIS', 'BBA',
    'Stout', 'Lager', 'Ale', 'Porter', 'Pilsner', 'Pils',
    'Wheat', 'Weizen', 'Wit', 'Sour', 'Saison', 'Lambic', 'Gose', 'Kolsch', 'Bitter',
    'Brown', 'Amber', 'Red', 'Blonde', 'Golden', 'Dark', 'Light', 'Pale',
    'Barleywine',
    
    // Modifiers
    'Imperial', 'Double', 'Triple', 'Quad', 'Quadrupel', 'Dubbel', 'Tripel',
    'Session', 'Hazy', 'Juicy', 'Milkshake', 'Pastry',
    
    // Origins
    'American', 'Belgian', 'German', 'English', 'Irish', 'Scottish', 'Czech',
    'Baltic', 'West Coast', 'East Coast', 'New England', 'Bohemian', 'NE',
    
    // Adjectives
    'Dry', 'Milk', 'Oatmeal', 'Coffee', 'Chocolate', 'Vanilla',
    'Fruited', 'Berliner', 'Hefeweizen', 'Dunkel', 'Bock', 'Maibock',
    'Doppelbock', 'Marzen', 'Oktoberfest', 'Rauchbier', 'Schwarzbier',
    'Vienna', 'India', 'Tropical', 'Citrus', 'Pine', 'Resinous',
    'Hoppy', 'Malty', 'Sweet', 'Tart', 'Funky', 'Earthy', 'Spicy',
    'Crisp', 'Smooth', 'Creamy', 'Wild', 'Spontaneous', 'Farmhouse', 'Robust',
    
    // Aging/Treatment
    'Bourbon Barrel', 'Wine Barrel', 'Oak Barrel',
    'Barrel Aged', 'Barrel-Aged', 'Wood Aged', 'Wood-Aged',
    'Oak Aged', 'Oak-Aged',
    'BA', 'Barrel', 'Cask', 'Aged',
    
    // Common suffixes
    'Strong Ale', 'Style', 'Beer', 'Brew', 'Brewed', 'Weisse', 'Weiss'
  ];
  
  // Create pattern for styles at the end (with word boundaries to avoid matching parts of words)
  // \b ensures we only match complete words, not parts like "BA" in "Balabiott" or "Brew" in "Brewski"
  const stylePattern = new RegExp(
    `\\s*[-–—]?\\s*\\b(${styleKeywords.join('|')})\\b\\s*[-–—]?\\s*$`,
    'gi'
  );
  
  // Remove styles from the end (multiple passes to catch chains like "Sour BA")
  let previousCleaned = '';
  let iterations = 0;
  const maxIterations = 5; // Prevent infinite loops
  
  while (cleaned !== previousCleaned && iterations < maxIterations) {
    previousCleaned = cleaned;
    cleaned = cleaned.replace(stylePattern, '').trim();
    iterations++;
  }
  
  // Remove styles from the beginning (with word boundaries)
  const prefixPattern = new RegExp(
    `^\\s*\\b(${styleKeywords.join('|')})\\b\\s*[-–—]?\\s*`,
    'gi'
  );
  
  cleaned = cleaned.replace(prefixPattern, '').trim();
  
  // Remove any remaining standalone hyphens or dashes at the end
  cleaned = cleaned.replace(/\s*[-–—]+\s*$/, '').trim();
  
  // If we cleaned everything away, return original
  if (cleaned.length === 0) {
    return name.trim();
  }
  
  return cleaned;
};

const normalize = (g: Partial<GeminiResult>, query: string): NormalizedBeer => {
  const beerName = g.beer_name ? cleanBeerName(g.beer_name) : query;
  return {
    id: beersDb.slugify(beerName),
    query,
    beer_name: beerName,
    brewery: g.brewery ?? 'Unknown',
    style: g.style ?? 'Unknown',
    abv: g.abv ?? null,
    ibu: null,
    description: g.description ?? null,
  };
};

const extractNamesFromImage = async (base64Data: string, mimeType: string): Promise<string[]> => {
  if (!process.env.GEMINI_API_KEY) throw new AppError(503, 'GEMINI_API_KEY is not configured');

  const timestamp = new Date().toISOString();
  console.log(`[${timestamp}] [ImageExtraction] Starting image analysis`);
  console.log(`[${timestamp}] [ImageExtraction] Image type: ${mimeType}, size: ${Math.round(base64Data.length / 1024)}KB`);

  const prompt = `You are an OCR (optical character recognition) tool specialized in beer labels. Your ONLY job is to read the EXACT TEXT printed on the labels in this image.

CRITICAL RULES — READ CAREFULLY:
1. Read ONLY what is literally printed on the labels. Treat this like a barcode scanner — you output exactly what the label says.
2. DO NOT substitute, correct, or replace any text with a beer name you know from training data.
   - WRONG: seeing "Speed Pale Ale" on a label and outputting "Speedway Stout"
   - WRONG: seeing "Kame Hame Ha" on a label and outputting "Pliny the Elder"
   - RIGHT: outputting exactly "Speed Pale Ale" because that's what the label says
3. DO NOT use your beer knowledge to "improve" or "correct" the names you see.
4. If a brewery name is visible alongside the beer name, include it: "Brewery BeerName"
5. If only the beer name is visible, use just the beer name
6. IGNORE volume indicators (473ML, 330ML, 350ML, 44CL, etc.)
7. IGNORE style descriptors appended after a dash (e.g. "Speed Pale Ale - NZ Pale Ale" → extract "Speed Pale Ale")

Return ONLY a JSON array of strings. No markdown, no explanation.
Examples: ["Salvador Speed Pale Ale", "Salvador Kame Hame Ha", "Salvador Melão Fofo"]
If no beer labels are visible, return [].`;

  const response = await ai.models.generateContent({
    model: 'gemini-2.5-flash',
    contents: [{
      role: 'user',
      parts: [
        { inlineData: { data: base64Data, mimeType } },
        { text: prompt },
      ],
    }],
  });
  
  const text = (response.text ?? '').trim();
  console.log(`[${timestamp}] [ImageExtraction] Raw Gemini response:`, text.substring(0, 500));

  const match = text.match(/\[[\s\S]*\]/);
  if (!match) {
    console.log(`[${timestamp}] [ImageExtraction] ✗ No JSON array found in response`);
    return [];
  }

  try {
    const rawNames = JSON.parse(match[0]) as unknown[];
    const filteredNames = rawNames
      .filter((n): n is string => typeof n === 'string' && n.trim().length > 0)
      .map((n) => n.trim());
    
    const cleanedNames = filteredNames.map((n) => cleanBeerName(n));
    
    console.log(`[${timestamp}] [ImageExtraction] ✓ Extracted ${cleanedNames.length} beer name(s):`);
    cleanedNames.forEach((name, i) => {
      if (filteredNames[i] !== name) {
        console.log(`[${timestamp}] [ImageExtraction]   ${i + 1}. "${filteredNames[i]}" → "${name}" (cleaned)`);
      } else {
        console.log(`[${timestamp}] [ImageExtraction]   ${i + 1}. "${name}"`);
      }
    });
    
    return cleanedNames;
  } catch (err) {
    console.error(`[${timestamp}] [ImageExtraction] ✗ Failed to parse JSON:`, err);
    return [];
  }
};

@injectable()
export class SearchBeersUseCase {
  public async execute(
    beers: string | string[] | undefined,
    imageFile: Express.Multer.File | undefined,
    userId: number | undefined,
  ): Promise<SearchResponse> {
    const timestamp = new Date().toISOString();
    console.log(`[${timestamp}] [SearchBeers] ════════════════════════════════════════`);
    console.log(`[${timestamp}] [SearchBeers] New search request started`);
    console.log(`[${timestamp}] [SearchBeers] Source: ${imageFile ? 'IMAGE' : 'TEXT'}, User ID: ${userId ?? 'anonymous'}`);
    
    let names: string[] = [];
    let source: SearchSource = 'list';

    if (imageFile) {
      source = 'image';
      console.log(`[${timestamp}] [SearchBeers] Processing image: "${imageFile.originalname}" (${imageFile.mimetype})`);
      const base64 = fs.readFileSync(imageFile.path).toString('base64');
      names = await extractNamesFromImage(base64, imageFile.mimetype);
      fs.unlink(imageFile.path, () => {});
      console.log(`[${timestamp}] [SearchBeers] Image analysis complete: ${names.length} beer(s) detected`);

      if (names.length === 0) {
        console.log(`[${timestamp}] [SearchBeers] No beers found in image, returning empty result`);
        return { source, beerNames: [], results: [] };
      }
    } else {
      if (!beers || (Array.isArray(beers) && beers.length === 0)) {
        throw new AppError(400, 'Provide "beers" (string/array) or upload an "image".');
      }

      names = Array.isArray(beers)
        ? beers.map((n) => n.trim()).filter(Boolean)
        : String(beers).split(/[\n,]+/).map((n) => n.trim()).filter(Boolean);

      // Clean beer names to remove any style suffixes
      const originalNames = [...names];
      names = names.map((n) => cleanBeerName(n));
      
      // Log any names that were cleaned
      originalNames.forEach((original, i) => {
        if (original !== names[i]) {
          console.log(`[${timestamp}] [SearchBeers] Cleaned input: "${original}" → "${names[i]}"`);
        }
      });

      source = names.length === 1 ? 'single' : 'list';
      console.log(`[${timestamp}] [SearchBeers] Processing ${names.length} beer(s) from ${source}`);
    }

    // External catalog sources are disabled. Reuse only explicitly selected
    // non-Untappd fields from existing records; never persist query placeholders
    // or trust process-cache entries that may predate the integration shutdown.
    const stored = names.length > 0
      ? await beersDb.findSearchableBeerDetailsByIds(names.map((name) => beersDb.slugify(name)))
      : [];
    const storedMap = new Map(stored.map((beer) => [beer.id, beer]));

    await beersDb.recordSearchHistory(userId ?? null, names.join(', '), source, names.length);

    const results = names.map((name) => {
      const beer = storedMap.get(beersDb.slugify(name));
      if (!beer) return normalize({}, name);
      return {
        id: beer.id,
        query: name,
        beer_name: beer.beerName,
        brewery: beer.brewery || 'Unknown',
        style: beer.style || 'Unknown',
        abv: beer.abv,
        ibu: beer.ibu,
        description: beer.description,
      };
    });
    const foundCount = results.filter(r => r.brewery !== 'Unknown').length;
    const notFoundCount = results.length - foundCount;
    
    console.log(`[${timestamp}] [SearchBeers] ════════════════════════════════════════`);
    console.log(`[${timestamp}] [SearchBeers] Search complete: ${foundCount} found, ${notFoundCount} not found`);
    console.log(`[${timestamp}] [SearchBeers] Returning ${results.length} total result(s)`);
    
    return { source, beerNames: names, results };
  }
}
