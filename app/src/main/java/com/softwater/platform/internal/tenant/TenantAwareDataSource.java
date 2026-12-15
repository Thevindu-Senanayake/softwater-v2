package com.softwater.platform.internal.tenant;

import com.softwater.platform.api.tenant.TenantContext;
import org.springframework.jdbc.datasource.DelegatingDataSource;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.Objects;
import java.util.UUID;

/** Applies the current scope whenever the pool lends a connection. */
public final class TenantAwareDataSource extends DelegatingDataSource {
    private final TenantContext tenant;

    public TenantAwareDataSource(DataSource target, TenantContext tenant) {
        super(target);
        this.tenant = Objects.requireNonNull(tenant, "tenant");
    }

    @Override
    public Connection getConnection() throws SQLException {
        return initialize(super.getConnection());
    }

    @Override
    public Connection getConnection(String username, String password) throws SQLException {
        return initialize(super.getConnection(username, password));
    }

    private Connection initialize(Connection connection) throws SQLException {
        try {
            applyScope(connection, false);
            return connection;
        } catch (SQLException | RuntimeException exception) {
            try {
                connection.close();
            } catch (SQLException closeFailure) {
                exception.addSuppressed(closeFailure);
            }
            throw exception;
        }
    }

    void applyScope(Connection connection, boolean transactionLocal) throws SQLException {
        try (var statement = connection.prepareStatement(
                "select set_config('app.org_id', ?, ?), set_config('app.scope', ?, ?)")) {
            statement.setString(1, tenant.currentOrg().map(UUID::toString).orElse(""));
            statement.setBoolean(2, transactionLocal);
            statement.setString(3, tenant.isPlatformScope() ? "ALL" : "");
            statement.setBoolean(4, transactionLocal);
            statement.execute();
        }
    }
}
