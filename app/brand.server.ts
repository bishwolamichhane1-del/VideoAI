// app/services/brand.server.ts
// Fetches the store's homepage HTML for brand DNA extraction

export async function fetchBrandHTML(storeDomain: string): Promise<string> {
  // Normalize domain
  const url = storeDomain.startsWith("http")
    ? storeDomain
    : `https://${storeDomain}`;

  try {
    const response = await fetch(url, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (compatible; BrandAnalyzer/1.0; +https://yourapp.com)",
        Accept: "text/html,application/xhtml+xml",
      },
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status} for ${url}`);
    }

    const html = await response.text();

    // Extract meaningful brand signals — strip scripts/styles to save tokens
    const cleaned = html
      // Remove script tags and their content
      .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "")
      // Remove style tags
      .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, "")
      // Remove SVG blobs
      .replace(/<svg[^>]*>[\s\S]*?<\/svg>/gi, "")
      // Remove comments
      .replace(/<!--[\s\S]*?-->/g, "")
      // Collapse whitespace
      .replace(/\s+/g, " ")
      .trim();

    // Gemini 2.5 Flash can handle large contexts — send up to 50k chars
    return cleaned.slice(0, 50_000);
  } catch (error: any) {
    console.error("fetchBrandHTML error:", error.message);
    // Return a minimal fallback so the AI can still make educated guesses
    return `Store domain: ${storeDomain}. Could not fetch HTML: ${error.message}`;
  }
}

// ─── Fetch all products from Shopify Admin GraphQL ───────────────────────────

export interface ShopifyProduct {
  id: string;
  title: string;
  description: string;
  handle: string;
  status: string;
  featuredImage?: {
    url: string;
    altText?: string;
  };
  images: {
    edges: Array<{
      node: {
        url: string;
        altText?: string;
      };
    }>;
  };
  priceRangeV2: {
    minVariantPrice: {
      amount: string;
      currencyCode: string;
    };
  };
  tags: string[];
  productType: string;
}

export const PRODUCTS_QUERY = `
  query GetProducts($first: Int!, $cursor: String) {
    products(first: $first, after: $cursor) {
      pageInfo {
        hasNextPage
        endCursor
      }
      edges {
        node {
          id
          title
          description
          handle
          status
          featuredImage {
            url
            altText
          }
          images(first: 5) {
            edges {
              node {
                url
                altText
              }
            }
          }
          priceRangeV2 {
            minVariantPrice {
              amount
              currencyCode
            }
          }
          tags
          productType
        }
      }
    }
  }
`;