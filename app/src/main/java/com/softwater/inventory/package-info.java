@ApplicationModule(allowedDependencies = {
        "platform::api",
        "identity::api",
        "ledger::api",
        "customers::api"
})
package com.softwater.inventory;

import org.springframework.modulith.ApplicationModule;
