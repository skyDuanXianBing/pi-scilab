export type VenueTier =
  | "CCF-A"
  | "CCF-B"
  | "CCF-C"
  | "SCI-Q1"
  | "Top-Preprint"
  | "Other";

export interface VenueMetadata {
  canonicalName: string;
  tier: VenueTier;
  accessDefault: "open" | "closed";
  domain: string;
  venueScore: number;
}

export interface ValueBreakdown {
  venueScore: number;
  citationVelocityScore: number;
  codeScore: number;
  relevanceScore: number;
  opennessBonus: number;
}

export interface EvaluatedPaperScores {
  ccfTier: VenueTier;
  valueScore: number;
  valueBreakdown: ValueBreakdown;
  tags: string[];
}

interface VenueRule {
  patterns: string[];
  canonicalName: string;
  tier: VenueTier;
  accessDefault: "open" | "closed";
  domain: string;
  venueScore: number;
}

const VENUE_RULES: VenueRule[] = [
  // CCF-A Closed-Access Journals (IEEE / ACM / Elsevier / Springer)
  {
    patterns: [
      "ieee transactions on pattern analysis and machine intelligence",
      "tpami",
      "ieee trans. pattern anal. mach. intell."
    ],
    canonicalName: "IEEE TPAMI",
    tier: "CCF-A",
    accessDefault: "closed",
    domain: "CV / Pattern Recognition",
    venueScore: 40
  },
  {
    patterns: [
      "international journal of computer vision",
      "ijcv"
    ],
    canonicalName: "IJCV",
    tier: "CCF-A",
    accessDefault: "closed",
    domain: "Computer Vision",
    venueScore: 39
  },
  {
    patterns: [
      "ieee transactions on image processing",
      "ieee trans. image process."
    ],
    canonicalName: "IEEE TIP",
    tier: "CCF-A",
    accessDefault: "closed",
    domain: "Image Processing / Vision",
    venueScore: 37
  },
  {
    patterns: [
      "ieee transactions on software engineering",
      "ieee trans. software eng."
    ],
    canonicalName: "IEEE TSE",
    tier: "CCF-A",
    accessDefault: "closed",
    domain: "Software Engineering / AI4SE",
    venueScore: 39
  },
  {
    patterns: [
      "acm transactions on software engineering and methodology",
      "tosem"
    ],
    canonicalName: "ACM TOSEM",
    tier: "CCF-A",
    accessDefault: "closed",
    domain: "Software Engineering / AI4SE",
    venueScore: 39
  },
  {
    patterns: [
      "acm transactions on information systems",
      "acm trans. inf. syst.",
      "tois"
    ],
    canonicalName: "ACM TOIS",
    tier: "CCF-A",
    accessDefault: "closed",
    domain: "IR / Recommender / NLP",
    venueScore: 37
  },
  {
    patterns: [
      "artificial intelligence",
      "artif. intell."
    ],
    canonicalName: "Artificial Intelligence (AIJ)",
    tier: "CCF-A",
    accessDefault: "closed",
    domain: "AI Foundations",
    venueScore: 37
  },
  {
    patterns: [
      "ieee transactions on knowledge and data engineering",
      "tkde"
    ],
    canonicalName: "IEEE TKDE",
    tier: "CCF-A",
    accessDefault: "closed",
    domain: "Data & Knowledge Engineering",
    venueScore: 37
  },
  // CCF-A Open-Access Journal
  {
    patterns: [
      "journal of machine learning research",
      "jmlr"
    ],
    canonicalName: "JMLR",
    tier: "CCF-A",
    accessDefault: "open",
    domain: "Machine Learning",
    venueScore: 40
  },
  // SCI-Q1 / Flagship Surveys (usually closed)
  {
    patterns: [
      "acm computing surveys",
      "csur"
    ],
    canonicalName: "ACM Computing Surveys",
    tier: "SCI-Q1",
    accessDefault: "closed",
    domain: "CS Survey",
    venueScore: 38
  },
  {
    patterns: [
      "nature machine intelligence"
    ],
    canonicalName: "Nature Machine Intelligence",
    tier: "SCI-Q1",
    accessDefault: "closed",
    domain: "AI Multidisciplinary",
    venueScore: 40
  },
  {
    patterns: [
      "nature communications",
      "nature methods",
      "science"
    ],
    canonicalName: "Nature / Science Portfolio",
    tier: "SCI-Q1",
    accessDefault: "closed",
    domain: "Multidisciplinary",
    venueScore: 38
  },
  // CCF-B Closed-Access Journals
  {
    patterns: [
      "ieee transactions on neural networks and learning systems",
      "tnnls"
    ],
    canonicalName: "IEEE TNNLS",
    tier: "CCF-B",
    accessDefault: "closed",
    domain: "Neural Networks",
    venueScore: 32
  },
  {
    patterns: [
      "pattern recognition"
    ],
    canonicalName: "Pattern Recognition",
    tier: "CCF-B",
    accessDefault: "closed",
    domain: "Pattern Recognition",
    venueScore: 31
  },
  {
    patterns: [
      "knowledge-based systems",
      "information fusion",
      "neural networks",
      "empirical software engineering",
      "journal of systems and software",
      "information and software technology"
    ],
    canonicalName: "CCF-B / SCI-Q1 Journal",
    tier: "CCF-B",
    accessDefault: "closed",
    domain: "AI / Software Engineering",
    venueScore: 30
  },
  // CCF-A & Top-Tier AI / SE Conferences
  {
    patterns: [
      "neural information processing systems",
      "neurips",
      "nips"
    ],
    canonicalName: "NeurIPS",
    tier: "CCF-A",
    accessDefault: "open",
    domain: "Machine Learning",
    venueScore: 40
  },
  {
    patterns: [
      "international conference on machine learning",
      "icml"
    ],
    canonicalName: "ICML",
    tier: "CCF-A",
    accessDefault: "open",
    domain: "Machine Learning",
    venueScore: 40
  },
  {
    patterns: [
      "international conference on learning representations",
      "iclr"
    ],
    canonicalName: "ICLR",
    tier: "CCF-A",
    accessDefault: "open",
    domain: "Deep Learning",
    venueScore: 40
  },
  {
    patterns: [
      "computer vision and pattern recognition",
      "cvpr"
    ],
    canonicalName: "CVPR",
    tier: "CCF-A",
    accessDefault: "open",
    domain: "Computer Vision",
    venueScore: 40
  },
  {
    patterns: [
      "international conference on computer vision",
      "iccv"
    ],
    canonicalName: "ICCV",
    tier: "CCF-A",
    accessDefault: "open",
    domain: "Computer Vision",
    venueScore: 39
  },
  {
    patterns: [
      "association for computational linguistics",
      "proceedings of the 62nd annual meeting",
      "acl"
    ],
    canonicalName: "ACL",
    tier: "CCF-A",
    accessDefault: "open",
    domain: "NLP / LLM",
    venueScore: 39
  },
  {
    patterns: [
      "aaai conference on artificial intelligence",
      "aaai"
    ],
    canonicalName: "AAAI",
    tier: "CCF-A",
    accessDefault: "open",
    domain: "Artificial Intelligence",
    venueScore: 37
  },
  {
    patterns: [
      "international joint conference on artificial intelligence",
      "ijcai"
    ],
    canonicalName: "IJCAI",
    tier: "CCF-A",
    accessDefault: "open",
    domain: "Artificial Intelligence",
    venueScore: 37
  },
  {
    patterns: [
      "international conference on software engineering",
      "icse"
    ],
    canonicalName: "ICSE",
    tier: "CCF-A",
    accessDefault: "closed",
    domain: "Software Engineering",
    venueScore: 40
  },
  {
    patterns: [
      "foundations of software engineering",
      "fse",
      "esec/fse"
    ],
    canonicalName: "FSE",
    tier: "CCF-A",
    accessDefault: "closed",
    domain: "Software Engineering",
    venueScore: 39
  },
  {
    patterns: [
      "automated software engineering",
      "ase"
    ],
    canonicalName: "ASE",
    tier: "CCF-A",
    accessDefault: "closed",
    domain: "Software Engineering",
    venueScore: 38
  },
  {
    patterns: [
      "sigkdd",
      "knowledge discovery and data mining",
      "kdd"
    ],
    canonicalName: "KDD",
    tier: "CCF-A",
    accessDefault: "closed",
    domain: "Data Mining",
    venueScore: 38
  },
  // CCF-B Conferences
  {
    patterns: [
      "european conference on computer vision",
      "eccv"
    ],
    canonicalName: "ECCV",
    tier: "CCF-B",
    accessDefault: "open",
    domain: "Computer Vision",
    venueScore: 34
  },
  {
    patterns: [
      "empirical methods in natural language processing",
      "emnlp"
    ],
    canonicalName: "EMNLP",
    tier: "CCF-B",
    accessDefault: "open",
    domain: "NLP / LLM",
    venueScore: 34
  },
  {
    patterns: [
      "naacl",
      "coling",
      "icassp",
      "icme",
      "saner",
      "msr",
      "issta"
    ],
    canonicalName: "CCF-B Conference",
    tier: "CCF-B",
    accessDefault: "open",
    domain: "AI / SE",
    venueScore: 30
  },
  {
    patterns: ["arxiv"],
    canonicalName: "arXiv Preprint",
    tier: "Top-Preprint",
    accessDefault: "open",
    domain: "Preprint",
    venueScore: 20
  }
];

export function classifyVenue(rawVenue?: string | null): VenueMetadata {
  const venue = (rawVenue || "").trim();
  const normalized = venue.toLowerCase();
  if (!normalized) {
    return {
      canonicalName: "Unknown Venue",
      tier: "Other",
      accessDefault: "open",
      domain: "AI / CS",
      venueScore: 14
    };
  }

  for (const rule of VENUE_RULES) {
    for (const pattern of rule.patterns) {
      if (pattern.length <= 4) {
        const wordRegex = new RegExp(`\\b${pattern}\\b`, "i");
        if (wordRegex.test(normalized)) {
          return {
            canonicalName: rule.canonicalName,
            tier: rule.tier,
            accessDefault: rule.accessDefault,
            domain: rule.domain,
            venueScore: rule.venueScore
          };
        }
      } else if (normalized.includes(pattern)) {
        return {
          canonicalName: rule.canonicalName,
          tier: rule.tier,
          accessDefault: rule.accessDefault,
          domain: rule.domain,
          venueScore: rule.venueScore
        };
      }
    }
  }

  // Heuristic for IEEE/ACM/Elsevier/Springer closed journals not explicitly listed
  if (
    normalized.includes("ieee transactions") ||
    normalized.includes("acm transactions") ||
    normalized.includes("elsevier") ||
    normalized.includes("springer")
  ) {
    return {
      canonicalName: venue,
      tier: "CCF-C",
      accessDefault: "closed",
      domain: "IEEE / ACM / Journal",
      venueScore: 25
    };
  }

  return {
    canonicalName: venue,
    tier: "Other",
    accessDefault: "open",
    domain: "AI / CS",
    venueScore: 16
  };
}

export function tierRankOrder(tier: VenueTier): number {
  switch (tier) {
    case "CCF-A":
      return 5;
    case "SCI-Q1":
      return 4;
    case "CCF-B":
      return 3;
    case "CCF-C":
      return 2;
    case "Top-Preprint":
      return 1;
    default:
      return 0;
  }
}

export function evaluatePaperValue(
  input: {
    title: string;
    abstract: string;
    venue: string;
    year: number;
    citationCount: number;
    isClosedAccess: boolean;
    codeUrl?: string | null;
  },
  topicKeywords: string[] = []
): EvaluatedPaperScores {
  const venueMeta = classifyVenue(input.venue);
  const currentYear = new Date().getFullYear();
  const ageYears = Math.max(1, currentYear - (input.year || currentYear) + 0.5);
  const citationsPerYear = (input.citationCount || 0) / ageYears;

  // Citation velocity score (0..25) using log scaling so recent breakthroughs and classics both register fairly
  const citationVelocityScore = Math.min(
    25,
    Math.round(Math.log10(1 + citationsPerYear * 2.5) * 12)
  );

  // Code reproducibility score (0..15)
  const hasCode = Boolean(input.codeUrl && input.codeUrl.trim().length > 0);
  const codeScore = hasCode ? 15 : 3;

  // Relevance score (0..15)
  const hay = `${input.title} ${input.abstract}`.toLowerCase();
  let relevanceScore = 9;
  if (topicKeywords.length > 0) {
    const cleanTokens = topicKeywords
      .flatMap((k) => k.toLowerCase().split(/[\s,;/]+/))
      .filter((t) => t.length >= 2);
    const matches = cleanTokens.filter((t) => hay.includes(t)).length;
    relevanceScore = Math.min(15, 5 + Math.round((matches / Math.max(1, cleanTokens.length)) * 10));
  }

  // Openness / accessibility bonus (0..5)
  const opennessBonus = input.isClosedAccess ? 2 : 5;

  const valueScore = Math.min(
    100,
    venueMeta.venueScore + citationVelocityScore + codeScore + relevanceScore + opennessBonus
  );

  const tags: string[] = [];
  if (venueMeta.tier !== "Other") tags.push(venueMeta.tier);
  tags.push(input.isClosedAccess ? "闭源期刊(元数据+摘要)" : "开源全文");
  if (hasCode) tags.push("含开源代码");
  if (citationsPerYear >= 25) tags.push("高被引增速");
  if ((input.year || 0) >= currentYear - 1) tags.push("前沿新文");

  return {
    ccfTier: venueMeta.tier,
    valueScore,
    valueBreakdown: {
      venueScore: venueMeta.venueScore,
      citationVelocityScore,
      codeScore,
      relevanceScore,
      opennessBonus
    },
    tags
  };
}
