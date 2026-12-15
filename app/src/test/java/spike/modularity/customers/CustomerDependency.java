package spike.modularity.customers;

import spike.modularity.billing.internal.BillingInternal;

public record CustomerDependency(BillingInternal billing) {
}
