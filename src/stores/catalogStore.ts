import { create } from 'zustand';
import { catalogService, type CatalogCountry, type CatalogCurrency } from '../services/catalogService';

// ─────────────────────────────────────────────────────────────────────────
// Catalogue serveur (P3) : l'app construit ses listes opérateurs/pays/devises
// depuis /catalog (piloté par l'admin « Marchés »), au lieu des listes en dur
// de config.ts. Les composants gardent config.ts en FALLBACK tant que le
// catalogue n'est pas chargé (offline / premier rendu).
// ─────────────────────────────────────────────────────────────────────────

// Map logo_key (réseau, côté serveur) → asset local. Tous les require() doivent
// être statiques (Metro). Clés = valeurs `logo_key` de lightlab_goes_networks.
const LOGO_BY_KEY: Record<string, any> = {
  pay_orange:   require('../../assets/operators/pay_orange.jpg'),
  pay_mtn:      require('../../assets/operators/pay_mtn.png'),
  pay_moov:     require('../../assets/operators/pay_moov.png'),
  pay_wave:     require('../../assets/operators/pay_wave.jpg'),
  pay_airtel:   require('../../assets/operators/pay_airtel.png'),
  pay_mpesa:    require('../../assets/operators/pay_mpesa.jpg'),
  pay_africell: require('../../assets/operators/pay_africell.png'),
  pay_afrimoney:require('../../assets/operators/pay_afrimoney.png'),
  pay_tmoney:   require('../../assets/operators/pay_tmoney.jpg'),
  pay_telecel:  require('../../assets/operators/pay_telecel.png'),
  pay_card:     require('../../assets/operators/pay_card.jpg'),
  pay_momo:     require('../../assets/operators/pay_momo.png'),
  // Opérateurs AfribaPay / Fincra additionnels (catalogue Marchés).
  pay_bank:       require('../../assets/operators/pay_bank.png'),
  pay_free:       require('../../assets/operators/pay_free.jpg'),
  pay_amanata:    require('../../assets/operators/pay_amanata.jpg'),
  pay_nita:       require('../../assets/operators/pay_nita.png'),
  pay_zamani:     require('../../assets/operators/pay_zamani.png'),
  pay_wligdicash: require('../../assets/operators/pay_wligdicash.png'),
  pay_celtiis:    require('../../assets/operators/pay_celtiis.png'),
  pay_djamo:      require('../../assets/operators/pay_djamo.png'),
  pay_coris:      require('../../assets/operators/pay_coris.webp'),
  pay_idmoney:    require('../../assets/operators/pay_idmoney.png'),
  pay_emoney:     require('../../assets/operators/pay_emoney.jpg'),
  pay_mobicash:   require('../../assets/operators/pay_mobicash.webp'),
  pay_equitel:    require('../../assets/operators/pay_equitel.png'),
  pay_halotel:    require('../../assets/operators/pay_halotel.png'),
  pay_tigo:       require('../../assets/operators/pay_tigo.png'),
  pay_tigopesa:   require('../../assets/operators/pay_tigopesa.jpeg'),
  pay_zamtel:     require('../../assets/operators/pay_zamtel.png'),
  pay_vodacom:    require('../../assets/operators/pay_vodacom.jpeg'),
  pay_vodafone:   require('../../assets/operators/pay_vodafone.jpg'),
  pay_safaricom:  require('../../assets/operators/pay_safaricom.jpeg'),
  pay_airtel_tigo: require('../../assets/operators/pay_airtel_tigo.png'),
  pay_expresso:   require('../../assets/operators/pay_expresso.png'),
  pay_wizall:     require('../../assets/operators/pay_wizall.jpg'),
  // Moyens de paiement chinois (Klasha CNY).
  pay_alipay:     require('../../assets/operators/pay_alipay.png'),
  pay_wechat:     require('../../assets/operators/pay_wechat.png'),
  pay_unionpay:   require('../../assets/operators/pay_unionpay.png'),
};
const DEFAULT_LOGO = LOGO_BY_KEY.pay_card;

/**
 * Logos de PASSERELLE (PayDunya, Fincra, Klasha, AfribaPay, KkiaPay). Ils ne
 * sont jamais un moyen de paiement : le client choisit « MTN », « Wave » ou
 * « Virement bancaire », pas la plomberie qui les achemine. Seul l'admin les
 * voit, en pastille de coin, via <GatewayBadge>.
 *
 * Ces clés arrivent pourtant du serveur (réseaux seedés sur 'pay_fincra' ou
 * 'paydunya'), et elles réapparaissent à chaque nouveau réseau créé par
 * markets:sync-catalog. On les neutralise ici, quoi qu'envoie le catalogue :
 * l'icône retombe sur le type de réseau (téléphone, banque, carte).
 */
const GATEWAY_LOGO_KEYS = new Set(['paydunya', 'pay_fincra', 'pay_klasha', 'afribapay', 'kkiapay']);

/** Icône neutre d'un réseau, par type : mobile money, banque ou carte. */
function neutralLogo(kind?: string): any {
  if (kind === 'bank') return LOGO_BY_KEY.pay_bank;
  if (kind === 'card') return LOGO_BY_KEY.pay_card;
  return LOGO_BY_KEY.pay_momo;
}

/** Logo client d'un réseau : son logo de marque, jamais celui de la passerelle. */
function networkLogo(net?: { logo_key: string; kind: string }): any {
  if (!net) return undefined;
  if (GATEWAY_LOGO_KEYS.has(net.logo_key)) return neutralLogo(net.kind);
  return LOGO_BY_KEY[net.logo_key] || neutralLogo(net.kind);
}

export interface CatalogOperator {
  id: string;
  name: string;
  flag: string;
  country: string;
  countries?: string[];
  currency?: string;
  rail?: string;
  withdraw: boolean;
  payin: boolean;
  afribapay?: boolean;
  kkiapay?: boolean;
  // Swychr : comme AfribaPay, montant converti par le backend en devise locale
  // (GHS, KES…) ; l'envoi hors zone CFA affiche un devis informatif.
  swychr?: boolean;
  // Réseau du corridor (mtn, moov, card, wave…) : sert à savoir si un moyen
  // encaisse par numéro de téléphone ou non, quelle que soit la forme du code.
  network?: string;
  // KkiaPay : moyen joué par la page de paiement hébergée (carte, wallets,
  // Orange) → l'app ouvre une page au lieu de demander un numéro.
  kkiapayHosted?: boolean;
  fincra?: boolean;
  // Code opérateur Fincra (ORANGE, MTN…) pour les corridors fincra-mm-<pays>-<op>.
  fincraOperator?: string;
  // Klasha : réutilise l'UI Fincra (fincra:true) ; ce flag route les appels API.
  klasha?: boolean;
  // Opérateur Klasha (MTN, ORANGE…) pour les corridors klasha-mm-<pays>-<op>.
  klashaOperator?: string;
  // Service Chine porté par la tuile (klasha-cny-bt/card/wallet/wechat).
  cnyService?: 'BANK_ACCOUNT' | 'BANK_CARD' | 'WALLET';
  // Marque du wallet chinois (WALLET) : Alipay ou WeChat → serviceCode Klasha.
  cnyServiceCode?: 'ALIPAY' | 'WECHAT';
  // Tuile Chine servie à la main (formulaire nom complet / WeChat ID / motif).
  cnyManual?: boolean;
  aggregator: string;
  logo: any;
  // Montant minimum d'envoi (devise du corridor), piloté par l'admin Marchés.
  minAmount?: number;
}
export interface CatalogCountryEntry { code: string; name: string; prefix: string; flag: string; }

// Drapeau emoji dérivé d'un code pays ISO-2 (US → 🇺🇸, EU → 🇪🇺, GB → 🇬🇧…).
// Fallback quand le pays n'a pas de drapeau stocké (rails internationaux).
function flagFromCode(code?: string): string {
  const c = (code || '').toUpperCase();
  if (c === 'INTL') return '🌍';
  if (!/^[A-Z]{2}$/.test(c)) return ''; // zones (XOF/XAF) etc. → pas de drapeau unique
  return String.fromCodePoint(...[...c].map((ch) => 0x1f1e6 + ch.charCodeAt(0) - 65));
}

// Rail Fincra déduit du code corridor.
function railFromCode(code: string): string | undefined {
  // Fincra Checkout (page hébergée) : fincra-checkout-<pays> → method=checkout.
  if (code.startsWith('fincra-checkout-')) return 'checkout';
  // MM par pays×opérateur : fincra-mm-<pays>-<operateur>.
  if (code.startsWith('fincra-mm-')) return 'mobile_money';
  if (code.endsWith('-mm')) return 'mobile_money';
  if (code.endsWith('-bt')) return 'bank_transfer';
  if (code.endsWith('-card')) return 'checkout';
  return undefined;
}

// Rail Fincra effectif : devises internationales en virement = SWIFT/SEPA
// (saisie IBAN/SWIFT manuelle), pas une liste de banques locales.
function fincraRailFor(code: string, currency?: string): string | undefined {
  const rail = railFromCode(code);
  if (rail === 'bank_transfer') {
    if (currency === 'USD' || currency === 'GBP') return 'SWIFT';
    if (currency === 'EUR') return 'SEPA';
  }
  return rail;
}

// Rail Klasha déduit du code corridor : klasha-checkout-<cc> → checkout (page hébergée
// « Open Banking » = Payment Link) ; klasha-mm-<pays>-<op> → mobile_money ;
// klasha-<cur>-bt → bank_transfer ; klasha-<cur>-card → checkout (réutilise l'UI
// carte Fincra) ; klasha-wire-<cur> → wire (transfert international, formulaire dédié).
function klashaRailFor(code: string): string | undefined {
  // Checkout hébergé « Open Banking » : le code ne finit pas par -card/-bt, donc les
  // tests plus bas le rateraient (rail=undefined → dépôt cassé). À placer EN PREMIER,
  // symétrique à fincra-checkout- dans railFromCode.
  if (code.startsWith('klasha-checkout-')) return 'checkout';
  if (code.startsWith('klasha-mm-')) return 'mobile_money';
  if (code.startsWith('klasha-wire-')) return 'wire';
  // Chine : 3 corridors (bt/card/wallet) → MÊME rail 'cny' (form C2C dédié), le
  // service est porté par l'opérateur (cnyService). À placer AVANT le test -card.
  if (code.startsWith('klasha-cny-')) return 'cny';
  if (code.endsWith('-bt')) return 'bank_transfer';
  if (code.endsWith('-card')) return 'checkout';
  return undefined;
}

// Service Klasha CNY déduit du code corridor (1 tuile par service).
// Alipay ET WeChat = même service WALLET (distingués par le serviceCode).
function klashaCnyService(code: string): 'BANK_ACCOUNT' | 'BANK_CARD' | 'WALLET' | undefined {
  if (code === 'klasha-cny-card')   return 'BANK_CARD';
  if (code === 'klasha-cny-wallet') return 'WALLET';
  if (code === 'klasha-cny-wechat') return 'WALLET';
  if (code === 'klasha-cny-bt')     return 'BANK_ACCOUNT';
  return undefined;
}
// serviceCode Klasha pour les wallets chinois (WALLET).
function klashaCnyServiceCode(code: string): 'ALIPAY' | 'WECHAT' | undefined {
  if (code === 'klasha-cny-wallet') return 'ALIPAY';
  if (code === 'klasha-cny-wechat') return 'WECHAT';
  return undefined;
}
// Logo par corridor CNY (marque du moyen chinois), indépendant du logo_key serveur.
function klashaCnyLogo(code: string): any | undefined {
  if (code === 'klasha-cny-card')   return LOGO_BY_KEY.pay_unionpay;
  if (code === 'klasha-cny-wallet') return LOGO_BY_KEY.pay_alipay;
  if (code === 'klasha-cny-wechat') return LOGO_BY_KEY.pay_wechat;
  if (code === 'klasha-cny-bt')     return LOGO_BY_KEY.pay_bank;
  return undefined;
}

function klashaCnyName(code: string): string {
  // Cohérent avec les autres corridors (« Virement bancaire (CUR) ») ; le drapeau 🇨🇳
  // indique déjà la Chine. UnionPay/Alipay/WeChat = noms de marque.
  if (code === 'klasha-cny-card')   return 'UnionPay (CNY)';
  if (code === 'klasha-cny-wallet') return 'Alipay (CNY)';
  if (code === 'klasha-cny-wechat') return 'WeChat (CNY)';
  return 'Virement bancaire (CNY)';
}

// Comme l'admin : sur les cartes et virements Fincra, on suffixe le nom avec la
// devise gérée : « Virement bancaire (NGN) », « Carte bancaire (XOF) ». Le Mobile
// Money n'est pas suffixé (le drapeau pays suffit à le distinguer).
const FINCRA_CUR_RAILS = new Set(['bank_transfer', 'SWIFT', 'SEPA', 'checkout', 'wire', 'cny']);
function fincraDisplayName(name: string, rail?: string, currency?: string): string {
  // Wire Klasha : nom explicite « Virement international (USD) ».
  if (rail === 'wire' && currency) return `Virement international (${currency})`;
  // CNY Klasha : virement bancaire Chine.
  if (rail === 'cny') return 'Virement Chine (CNY)';
  if (!rail || !currency || !FINCRA_CUR_RAILS.has(rail)) return name;
  return name.includes(currency) ? name : `${name} (${currency})`;
}

export interface CatalogZoneEntry { code: string; flag: string; name: string; phone: string; }

interface CatalogState {
  operators: CatalogOperator[];
  countries: CatalogCountryEntry[];
  currencies: CatalogCurrency[];
  payoutCountries: string[];
  // Sous-pays par zone-devise (XOF/XAF…) + indicatifs, depuis le catalogue Marchés.
  zones: Record<string, CatalogZoneEntry[]>;
  dialByCode: Record<string, string>;
  isLoaded: boolean;
  isLoading: boolean;
  fetchCatalog: () => Promise<void>;
}

export const useCatalogStore = create<CatalogState>((set, get) => ({
  operators: [],
  countries: [],
  currencies: [],
  payoutCountries: [],
  zones: {},
  dialByCode: {},
  isLoaded: false,
  isLoading: false,

  fetchCatalog: async () => {
    if (get().isLoading) return;
    set({ isLoading: true });
    try {
      const cat = await catalogService.getCatalog();

      const netByCode: Record<string, { label: string; logo_key: string; kind: string }> = {};
      cat.networks.forEach((n) => { netByCode[n.code] = { label: n.label, logo_key: n.logo_key, kind: n.kind }; });

      const countryByCode: Record<string, CatalogCountry> = {};
      cat.countries.forEach((c) => { countryByCode[c.code] = c; });

      // Pays actifs : /catalog.countries ne renvoie que les is_active=1. Un corridor
      // dont le pays est désactivé ne doit donc PAS produire d'opérateur.
      const activeCountries = new Set(cat.countries.map((c) => c.code));

      // Membres d'une zone (XOF/XAF), restreints aux pays ACTIFS → opérateurs Fincra zonaux.
      const zoneMembers: Record<string, string[]> = {};
      cat.countries.forEach((c) => {
        if (c.zone) (zoneMembers[c.zone] ??= []).push(c.code);
      });

      const operators: CatalogOperator[] = cat.corridors
        // Garde le corridor si : zone avec ≥1 pays membre actif, ou pays ISO actif.
        .filter((r) => (zoneMembers[r.country]?.length ?? 0) > 0 || activeCountries.has(r.country))
        .map((r) => {
        const net = netByCode[r.network];
        const isZone = !!zoneMembers[r.country];
        const isFincraAgg = r.aggregator === 'fincra' || r.aggregator === 'fincra_checkout';
        const isKlashaAgg = r.aggregator === 'klasha' || r.aggregator === 'klasha_checkout';
        // Klasha réutilise la machinerie UI Fincra (fincra:true) → rail dérivé pareil.
        // fincra_checkout (page hébergée `fincra-checkout-<cc>`) = TOUJOURS rail checkout :
        // le code ne finit pas par -card/-bt, donc railFromCode le raterait (rail=undefined
        // → ni carte ni checkout → le dépôt EU retombe sur un virement). cf. corridor FR payin.
        const fincraRail = (r.aggregator === 'fincra_checkout' || r.aggregator === 'klasha_checkout') ? 'checkout'
                         : isFincraAgg ? fincraRailFor(r.code, r.currency)
                         : isKlashaAgg ? klashaRailFor(r.code) : undefined;
        // Le label réseau est suffixé de l'agrégateur côté admin (distinction
        // corridor) : le client ne doit jamais voir ces marques. On les retire.
        const stripAgg = (s: string) => s.replace(/\s*\((?:fincra|klasha|afribapay|paydunya|kkiapay|payci|swychr)\)\s*$/i, '');
        const baseName = stripAgg(net?.label ?? r.network);
        // Libellé propre au corridor, saisi dans Marchés. Plusieurs moyens d'un
        // même réseau peuvent coexister sur un pays (les cartes, notamment) : sans
        // ça, ils s'afficheraient tous sous le même nom. On ne le prend que s'il
        // s'écarte du libellé par défaut du réseau, sinon on garde le calcul de
        // nom habituel (suffixe devise des rails Fincra/Klasha, noms Chine…).
        const corridorLabel = stripAgg(String(r.label ?? '').trim());
        const customLabel = corridorLabel && corridorLabel !== baseName ? corridorLabel : '';
        return {
          id: r.code,
          name: customLabel
            || ((isKlashaAgg && r.code.startsWith('klasha-cny-'))
            ? klashaCnyName(r.code)
            : ((isFincraAgg || isKlashaAgg) ? fincraDisplayName(baseName, fincraRail, r.currency) : baseName)),
          // Service Chine (BANK_ACCOUNT|BANK_CARD|WALLET) porté par la tuile.
          cnyService: isKlashaAgg ? klashaCnyService(r.code) : undefined,
          // Wallet chinois (Alipay/WeChat) → serviceCode Klasha.
          cnyServiceCode: isKlashaAgg ? klashaCnyServiceCode(r.code) : undefined,
          cnyManual: (r as any).manual === true || undefined,
          // Drapeau : celui du pays catalogue, sinon dérivé du code ISO (US/EU/GB/NG…
          // pays des rails internationaux souvent sans emoji stocké en base).
          flag: countryByCode[r.country]?.flag || flagFromCode(r.country),
          country: r.country,
          countries: isZone ? zoneMembers[r.country] : undefined,
          currency: r.currency,
          // fincra_checkout (page hébergée) traité comme Fincra, rail = checkout.
          rail: fincraRail,
          withdraw: !!r.payout,
          payin: !!r.payin,
          // Capacité brute (≠ activé) : distingue un corridor PAYOUT-ONLY d'un
          // corridor désactivé. Défaut true si absent (backend ancien / fallback).
          supportsPayin:  (r as any).supports_payin  !== false,
          supportsPayout: (r as any).supports_payout !== false,
          afribapay: r.aggregator === 'afribapay' || undefined,
          kkiapay: r.aggregator === 'kkiapay' || undefined,
          swychr: r.aggregator === 'swychr' || undefined,
          network: r.network,
          // Carte, wallets et Orange chez KkiaPay : le paiement se fait sur la
          // page hébergée (widget), qui recueille elle-même ce qu'il lui faut.
          kkiapayHosted: (r.aggregator === 'kkiapay'
            && (r.code.startsWith('kkiapay-card-')
              || r.code.startsWith('kkiapay-wallet-')
              || r.code.endsWith('-orange'))) || undefined,
          // Klasha réutilise l'UI Fincra → fincra:true aussi pour les corridors klasha.
          fincra: (r.aggregator === 'fincra' || r.aggregator === 'fincra_checkout' || r.aggregator === 'klasha' || r.aggregator === 'klasha_checkout') || undefined,
          klasha: (r.aggregator === 'klasha' || r.aggregator === 'klasha_checkout') || undefined,
          // Opérateur MM (ORANGE…) porté par les corridors fincra-mm-/klasha-mm-.
          fincraOperator: (r.code.startsWith('fincra-mm-') || r.code.startsWith('klasha-mm-')) ? r.network.toUpperCase() : undefined,
          klashaOperator: r.code.startsWith('klasha-mm-') ? r.network.toUpperCase() : undefined,
          aggregator: r.aggregator,
          // Minimum d'envoi du corridor (devise destination), affiché et bloqué
          // côté app, revérifié par le backend à l'exécution.
          minAmount: (r.min_payout_amount ?? undefined) || undefined,
          logo: (isKlashaAgg && klashaCnyLogo(r.code)) || networkLogo(net) || DEFAULT_LOGO,
        };
      });

      const countries: CatalogCountryEntry[] = cat.countries
        .filter((c) => c.code !== 'INTL' && /^[A-Z]{2}$/.test(c.code))
        .map((c) => ({ code: c.code, name: c.name, prefix: `+${c.dial_code}`, flag: c.flag }));

      // Sous-pays par zone-devise (XOF/XAF…) + indicatifs, depuis le catalogue.
      const zones: Record<string, CatalogZoneEntry[]> = {};
      const dialByCode: Record<string, string> = {};
      cat.countries.forEach((c) => {
        if (/^[A-Z]{2}$/.test(c.code)) dialByCode[c.code] = String(c.dial_code ?? '');
        if (c.zone && /^[A-Z]{2}$/.test(c.code)) {
          (zones[c.zone] ??= []).push({ code: c.code, flag: c.flag, name: c.name, phone: String(c.dial_code ?? '') });
        }
      });

      set({
        operators,
        countries,
        currencies: cat.currencies,
        payoutCountries: cat.payout_countries,
        zones,
        dialByCode,
        isLoaded: true,
        isLoading: false,
      });
    } catch {
      set({ isLoading: false }); // garde l'état précédent ; fallback config.ts
    }
  },
}));
