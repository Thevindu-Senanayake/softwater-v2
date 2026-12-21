package com.softwater.platform.internal.tenant;

import com.softwater.platform.api.error.BusinessException;
import com.softwater.platform.api.time.BusinessClock;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.TransactionSystemException;
import org.springframework.transaction.support.TransactionTemplate;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.SQLException;
import java.time.ZoneId;
import java.util.UUID;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

class TenantTransactionSupportTest {
    @Test
    void scopeRestoreFailureRollsBackAndPreservesWorkFailure() throws SQLException {
        var pool = mock(DataSource.class);
        var connection = mock(Connection.class);
        var statement = mock(PreparedStatement.class);
        when(pool.getConnection()).thenReturn(connection);
        when(connection.prepareStatement(anyString())).thenReturn(statement);
        var tenant = new TenantTransactionSupport(pool, mock(BusinessClock.class));
        var transaction = new TransactionTemplate(tenant.transactionManager());
        var workFailure = new IllegalStateException("work");
        var restoreFailure = new SQLException("restore");
        // Checkout, transaction start and platform entry succeed. Restoring the prior scope fails.
        when(statement.execute()).thenReturn(true, true, true).thenThrow(restoreFailure);

        assertThatThrownBy(() -> transaction.executeWithoutResult(status ->
                tenant.runAsPlatform((Runnable) () -> {
                    assertThat(tenant.isPlatformScope()).isTrue();
                    throw workFailure;
                }))).isSameAs(workFailure);

        assertThat(workFailure.getSuppressed()).singleElement()
                .isInstanceOf(TransactionSystemException.class)
                .extracting(Throwable::getCause).isSameAs(restoreFailure);
        verify(connection).rollback();
        assertThat(tenant.isPlatformScope()).isFalse();
    }

    @Test
    void platformRunnableClearsScopeOnSuccess() {
        var tenant = new TenantTransactionSupport(mock(DataSource.class), mock(BusinessClock.class));
        tenant.runAsPlatform(() -> { assertThat(tenant.isPlatformScope()).isTrue(); });
        assertThat(tenant.isPlatformScope()).isFalse();
    }

    @Test
    void failedNestedScopeRestoresTenantAndClearsThread() {
        var clock = mock(BusinessClock.class);
        var zone = ZoneId.of("Asia/Colombo");
        when(clock.zone()).thenReturn(zone);
        var tenant = new TenantTransactionSupport(mock(DataSource.class), clock);
        var org = UUID.randomUUID();
        assertThat(tenant.zoneId()).isEqualTo(zone);
        tenant.runAs(org, () -> {
            assertThatThrownBy(() -> tenant.runAsPlatform((Runnable) () -> {
                assertThat(tenant.isPlatformScope()).isTrue();
                tenant.requireOrg();
            })).isInstanceOf(BusinessException.class);
            assertThat(tenant.requireOrg()).isEqualTo(org);
            assertThat(tenant.isPlatformScope()).isFalse();
        });
        assertThat(tenant.currentOrg()).isEmpty();
    }

    @Test
    void failedScopeInitializationClosesConnectionAndPreservesBothFailures() throws SQLException {
        var pool = mock(DataSource.class);
        var connection = mock(Connection.class);
        var setup = new SQLException("scope");
        var close = new SQLException("close");
        when(pool.getConnection("user", "")).thenReturn(connection);
        when(connection.prepareStatement(anyString())).thenThrow(setup);
        doThrow(close).when(connection).close();
        var tenant = new TenantTransactionSupport(pool, mock(BusinessClock.class));
        assertThatThrownBy(() -> tenant.dataSource().getConnection("user", ""))
                .isSameAs(setup).hasSuppressedException(close);
        verify(connection).close();
    }
}
