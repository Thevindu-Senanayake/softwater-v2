# contracts - Softwater v2 cross-module API (compilable, JDK-only)

This directory is the ONE source of truth for every type that crosses a module boundary: platform shared kernel, the
`api` packages of identity, ledger, customers, inventory, billing, and the event records. Specs `01`..`05` and `07`
describe behaviour; they must not define or redefine these types (see `specs/06-contracts.md`, rule C-1).

## Hard rules
1. Compiles with plain `javac --release 21` and NO classpath. Only JDK types (`java.util`, `java.time`, `java.math`,
   `java.io`, `java.net`, `java.util.function`, `java.lang.annotation`). No Spring, no Jakarta, no Jackson, no Lombok.
2. Public API of a module = `com.softwater.<module>.api` (interfaces, records, enums) and
   `com.softwater.<module>.api.event` (events). SPI interfaces implemented by another module live in the package of the
   module that DEFINES the SPI (`ledger.api.spi.LedgerDirectory`, `identity.api.TicketLinkTarget`).
3. Annotations in this module are JDK annotations only (`@Retention`, `@Target`). `package-info.java` files carrying
   `@NamedInterface` are NOT here: they live in `app/src/main/java/com/softwater/<module>/api/package-info.java`
   (`@NamedInterface("api")`) and `.../api/event/package-info.java` (`@NamedInterface("events")`), because they need the
   Spring Modulith dependency. The packages are split across the `contracts` jar and `app` output; that is legal on the
   classpath and is verified by the Boot 4 spike (S0, criterion 5).
4. Every method has Javadoc stating transaction behaviour and failure codes where non-obvious. Behaviour lives in the
   owning spec; the signature lives here.
5. A change to this directory needs a PR approved by the owner of the changed module and by every consumer listed in
   `specs/06-contracts.md` section 3 (matrix). Additive changes only after tag `contracts-v1` (day 2); breaking changes
   need a decision entry in `specs/00-DECISIONS.md`.

## Layout
```
contracts/
  build.gradle.kts            java-library, release 21, no dependencies; wired as project(":contracts") by app and tools
  compile.sh / compile.ps1    plain javac check used by CI job `contracts-javac` and by the Definition of Done
  src/main/java/com/softwater/
    platform/api/{tenant,security,error,event,money,id,paging,idempotency,time,audit,files,crypto,installment,task,numbering,sms,attention,kernel,output,tx,org}
    identity/api, identity/api/event
    ledger/api, ledger/api/spi, ledger/api/event
    customers/api, customers/api/event
    inventory/api, inventory/api/event
    billing/api/event            (billing exposes no query/command interface in v2.0)
    notifications/               (nothing: notifications exposes no API; it only consumes events)
```

## How to compile
```
./compile.sh            # bash
./compile.ps1           # PowerShell
```
Both run `javac --release 21 -Xlint:all,-serial -d <tmp> <all source files>`. Expected: exit code 0 and the single line
`contracts: javac OK (N files)`; any javac diagnostic is a failure.

## Using it from `app`
`app/build.gradle.kts`: `implementation(project(":contracts"))`. Implement the interfaces in
`com.softwater.<module>.internal.*`; never copy a record into a module. Test doubles for these interfaces live in
`testFixtures` of the owning module (for example `FakePostingApi` in ledger testFixtures) so other modules can unit test
without Spring.

## Version
`contracts-v1` is tagged when the Boot 4 spike (S0) and the contracts review (T0) are green. Until then changes are free.
