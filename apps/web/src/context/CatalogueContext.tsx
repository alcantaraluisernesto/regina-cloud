import type {
  ConfigurationRecord,
  ConfiguratorPricingRules,
  ExperimentVariant,
  Plan,
  Product,
} from '@regina/types';
import {
  DEFAULT_CONFIGURATOR_PRICING,
  DEFAULT_PLANS,
  DEFAULT_PRODUCTS,
  PRIVACY_NOTICE_VERSION,
} from '@regina/validation/client';
import * as React from 'react';
import { getAnonymousVisitorId } from '../lib/analytics';
import { fetchExperimentAssignment, fetchPlans, fetchProducts } from '../lib/api';

interface ExperimentAssignmentState {
  experiment_key: string;
  variant_key: string;
  payload: ExperimentVariant;
}

interface CatalogueContextValue {
  products: Product[];
  plans: Plan[];
  pricingRules: ConfiguratorPricingRules;
  privacyNoticeVersion: string;
  earlyAccessBanner: string;
  experiment: ExperimentAssignmentState | null;
  lastSavedConfiguration: ConfigurationRecord | null;
  setLastSavedConfiguration: (cfg: ConfigurationRecord | null) => void;
  loading: boolean;
}

const CatalogueContext = React.createContext<CatalogueContextValue>({
  products: DEFAULT_PRODUCTS,
  plans: DEFAULT_PLANS,
  pricingRules: DEFAULT_CONFIGURATOR_PRICING,
  privacyNoticeVersion: PRIVACY_NOTICE_VERSION,
  earlyAccessBanner:
    'Early Access · Proposed UK & European cloud plans in GBP. No payment or binding reservation required.',
  experiment: null,
  lastSavedConfiguration: null,
  setLastSavedConfiguration: () => undefined,
  loading: false,
});

export function CatalogueProvider({ children }: { children: React.ReactNode }) {
  const [products, setProducts] = React.useState<Product[]>(DEFAULT_PRODUCTS);
  const [plans, setPlans] = React.useState<Plan[]>(DEFAULT_PLANS);
  const [pricingRules, setPricingRules] = React.useState<ConfiguratorPricingRules>(
    DEFAULT_CONFIGURATOR_PRICING,
  );
  const [privacyNoticeVersion, setPrivacyNoticeVersion] = React.useState(PRIVACY_NOTICE_VERSION);
  const [earlyAccessBanner, setEarlyAccessBanner] = React.useState(
    'Early Access · Proposed UK & European cloud plans in GBP. No payment or binding reservation required.',
  );
  const [experiment, setExperiment] = React.useState<ExperimentAssignmentState | null>(null);
  const [lastSavedConfiguration, setLastSavedConfiguration] =
    React.useState<ConfigurationRecord | null>(null);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    let active = true;
    const visitorId = getAnonymousVisitorId();

    Promise.allSettled([
      fetchProducts(),
      fetchPlans(),
      fetchExperimentAssignment(visitorId, 'hero_cta_copy'),
    ]).then(([productsRes, plansRes, expRes]) => {
      if (!active) return;

      if (productsRes.status === 'fulfilled' && productsRes.value.products.length > 0) {
        setProducts(productsRes.value.products);
        setEarlyAccessBanner(productsRes.value.early_access_banner);
        setPrivacyNoticeVersion(productsRes.value.privacy_notice_version);
      }

      if (plansRes.status === 'fulfilled') {
        if (plansRes.value.plans.length > 0) {
          setPlans(plansRes.value.plans);
        }
        if (plansRes.value.configurator_pricing) {
          setPricingRules(plansRes.value.configurator_pricing);
        }
      }

      if (expRes.status === 'fulfilled' && expRes.value.enabled && expRes.value.assignment) {
        setExperiment(expRes.value.assignment);
      }

      setLoading(false);
    });

    return () => {
      active = false;
    };
  }, []);

  return (
    <CatalogueContext.Provider
      value={{
        products,
        plans,
        pricingRules,
        privacyNoticeVersion,
        earlyAccessBanner,
        experiment,
        lastSavedConfiguration,
        setLastSavedConfiguration,
        loading,
      }}
    >
      {children}
    </CatalogueContext.Provider>
  );
}

export function useCatalogue() {
  return React.useContext(CatalogueContext);
}
