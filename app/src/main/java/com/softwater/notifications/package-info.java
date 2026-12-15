@ApplicationModule(allowedDependencies = {
        "platform::api",
        "identity::events",
        "billing::events",
        "inventory::events"
})
package com.softwater.notifications;

import org.springframework.modulith.ApplicationModule;
