package com.softwater.platform.internal.tenant;

import com.softwater.platform.api.error.BusinessException;
import com.softwater.platform.api.error.ErrorCode;
import com.softwater.platform.api.tenant.TenantContext;
import com.softwater.platform.api.time.BusinessClock;
import org.springframework.jdbc.datasource.ConnectionHolder;
import org.springframework.jdbc.support.JdbcTransactionManager;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.TransactionSystemException;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.SQLException;
import java.time.ZoneId;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Supplier;

/** Prototype that shares one scope stack between JDBC checkout and the JDBC transaction manager. */
public final class TenantTransactionSupport implements TenantContext {
    private final ThreadLocal<Deque<Scope>> scopes = new ThreadLocal<>();
    private final BusinessClock clock;
    private final TenantAwareDataSource dataSource;
    private final PlatformTransactionManager transactionManager;

    public TenantTransactionSupport(DataSource pool, BusinessClock clock) {
        this.clock = Objects.requireNonNull(clock, "clock");
        dataSource = new TenantAwareDataSource(pool, this);
        transactionManager = new JdbcTransactionManager(dataSource) {
            @Override
            protected void prepareTransactionalConnection(Connection connection, TransactionDefinition definition)
                    throws SQLException {
                super.prepareTransactionalConnection(connection, definition);
                dataSource.applyScope(connection, true);
            }
        };
    }

    public DataSource dataSource() {
        return dataSource;
    }

    public PlatformTransactionManager transactionManager() {
        return transactionManager;
    }

    @Override
    public Optional<UUID> currentOrg() {
        return currentScope().map(Scope::orgId);
    }

    @Override
    public UUID requireOrg() {
        return currentOrg().orElseThrow(() -> new BusinessException(ErrorCode.INVALID_ORG));
    }

    @Override
    public boolean isPlatformScope() {
        return currentScope().map(Scope::platform).orElse(false);
    }

    @Override
    public ZoneId zoneId() {
        return clock.zone();
    }

    @Override
    public <T> T runAs(UUID orgId, Supplier<T> work) {
        return inScope(new Scope(Objects.requireNonNull(orgId, "orgId"), false), work);
    }

    @Override
    public void runAs(UUID orgId, Runnable work) {
        runAs(orgId, () -> {
            work.run();
            return null;
        });
    }

    @Override
    public <T> T runAsPlatform(Supplier<T> work) {
        return inScope(new Scope(null, true), work);
    }

    @Override
    public void runAsPlatform(Runnable work) {
        runAsPlatform(() -> {
            work.run();
            return null;
        });
    }

    private Optional<Scope> currentScope() {
        var stack = scopes.get();
        return stack == null ? Optional.empty() : Optional.ofNullable(stack.peek());
    }

    private <T> T inScope(Scope scope, Supplier<T> work) {
        var stack = scopes.get();
        if (stack == null) {
            stack = new ArrayDeque<>();
            scopes.set(stack);
        }
        stack.push(scope);
        Throwable failure = null;
        try {
            applyToActiveTransaction();
            return work.get();
        } catch (RuntimeException | Error exception) {
            failure = exception;
            throw exception;
        } finally {
            stack.pop();
            if (stack.isEmpty()) {
                scopes.remove();
            }
            try {
                applyToActiveTransaction();
            } catch (RuntimeException restoreFailure) {
                if (failure == null) {
                    throw restoreFailure;
                }
                failure.addSuppressed(restoreFailure);
            }
        }
    }

    private void applyToActiveTransaction() {
        if (TransactionSynchronizationManager.isActualTransactionActive()
                && TransactionSynchronizationManager.getResource(dataSource) instanceof ConnectionHolder holder) {
            try {
                dataSource.applyScope(holder.getConnection(), true);
            } catch (SQLException exception) {
                throw new TransactionSystemException("Could not apply the tenant scope to the transaction", exception);
            }
        }
    }

    private record Scope(UUID orgId, boolean platform) {}
}
