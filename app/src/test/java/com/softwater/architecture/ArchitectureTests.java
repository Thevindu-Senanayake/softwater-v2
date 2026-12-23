package com.softwater.architecture;

import com.softwater.platform.api.tenant.TenantContext;
import com.softwater.platform.api.tx.RetryableCommand;
import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.domain.JavaCodeUnit;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.annotation.Transactional;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.fail;

class ArchitectureTests {
    private static final JavaClasses APP = new ClassFileImporter()
            .withImportOption(new ImportOption.DoNotIncludeTests()).importPackages("com.softwater");

    private static final Set<String> PLATFORM_CALLERS = Set.of(
            "com.softwater.identity.internal.auth.AuthService",
            "com.softwater.identity.internal.auth.OtpService",
            "com.softwater.identity.internal.auth.RefreshService",
            "com.softwater.identity.internal.auth.DbPrincipalLoader",
            "com.softwater.identity.internal.application.PrincipalLoaderImpl",
            "com.softwater.identity.internal.application.OrgResolverImpl",
            "com.softwater.identity.internal.application.OrgService",
            "com.softwater.identity.internal.application.AuthService",
            "com.softwater.platform.internal.outbox.OutboxPoller",
            "com.softwater.platform.internal.idempotency.IdempotencyCleaner",
            "com.softwater.inventory.internal.stock.StockReconciliationJob",
            "com.softwater.notifications.internal.delivery.DeliveryDispatcher",
            "com.softwater.notifications.internal.delivery.DeliveryRetentionJob",
            "com.softwater.ledger.internal.ops.BalanceDriftJob",
            "com.softwater.platform.internal.flyway.ModuleFlywayRunner");

    @Test
    void runAsPlatformOnlyFromAllowList() {
        checkPlatform(APP);
        assertThrows(AssertionError.class, () -> checkPlatform(new ClassFileImporter().importClasses(Outside.class)));
    }

    private static void checkPlatform(JavaClasses classes) {
        for (var source : classes) {
            for (var call : source.getMethodCallsFromSelf()) {
                if (!call.getName().equals("runAsPlatform")
                        || !call.getTargetOwner().isAssignableTo(TenantContext.class)) continue;
                // The Runnable overload delegates to the Supplier overload in the context itself.
                if (source.isAssignableTo(TenantContext.class) && call.getOrigin().getName().equals("runAsPlatform")
                        && call.getTargetOwner().equals(source)) continue;
                if (!PLATFORM_CALLERS.contains(source.getName())) fail(call.getDescription());
            }
        }
    }

    @Test
    void retryableCommandOnlyOnEntryPoints() {
        checkCommands(APP);
        assertThrows(AssertionError.class, () -> checkCommands(new ClassFileImporter().importClasses(Nested.class)));
    }

    private static boolean transactional(JavaCodeUnit method) {
        return method.isAnnotatedWith(Transactional.class) || method.getOwner().isAnnotatedWith(Transactional.class);
    }

    private static void checkCommands(JavaClasses classes) {
        for (var source : classes) {
            for (var method : source.getMethods()) {
                if (!method.isAnnotatedWith(RetryableCommand.class)) continue;
                if (transactional(method) || method.getModifiers().contains(
                        com.tngtech.archunit.core.domain.JavaModifier.PRIVATE)) fail(method.getFullName());
                for (var call : method.getCallsOfSelf()) {
                    var caller = call.getOriginOwner();
                    boolean controller = caller.isAnnotatedWith(org.springframework.web.bind.annotation.RestController.class)
                            || caller.isAnnotatedWith(org.springframework.stereotype.Controller.class);
                    boolean job = caller.getSimpleName().endsWith("Job") || caller.getSimpleName().endsWith("Step")
                            || caller.isAssignableTo("org.springframework.batch.core.step.tasklet.Tasklet")
                            || call.getOrigin().isAnnotatedWith(org.springframework.scheduling.annotation.Scheduled.class);
                    if ((!controller && !job) || transactional(call.getOrigin())
                            || call.getOrigin().isAnnotatedWith(RetryableCommand.class)) {
                        fail(call.getDescription());
                    }
                }
            }
        }
    }

    static class Outside {
        void call(TenantContext context) {
            context.runAsPlatform(() -> {});
        }
    }

    @Transactional
    static class Nested {
        @RetryableCommand
        public void execute() {}
    }
}
