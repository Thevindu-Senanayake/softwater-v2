@ApplicationModule(allowedDependencies = {
        "platform::api",
        "identity::api",
        "identity::events",
        "ledger::api",
        "ledger::events",
        "customers::api",
        "customers::events",
        "inventory::api"
})
package com.softwater.billing;

import org.springframework.modulith.ApplicationModule;
