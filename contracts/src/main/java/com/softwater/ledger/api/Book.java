package com.softwater.ledger.api;

/** GENERAL = v1 ledger table; AGENT = v1 agent_ledger table (subscription accounts). Same tables, discriminator column (D-025). */
public enum Book {
    GENERAL, AGENT
}
