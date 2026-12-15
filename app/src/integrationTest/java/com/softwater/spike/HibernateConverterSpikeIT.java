package com.softwater.spike;

import com.softwater.platform.api.money.Money;
import jakarta.persistence.EntityManagerFactory;
import org.hibernate.SessionFactory;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.jdbc.core.simple.JdbcClient;

import java.math.BigDecimal;
import java.nio.file.Path;

import static org.assertj.core.api.Assertions.assertThat;

class HibernateConverterSpikeIT {
    @TempDir
    Path migrations;

    @Test
    void validatesMigratedColumnFamiliesAndRoundTripsMoney() throws Exception {
        try (var database = new SpikePostgres(migrations)) {
            database.migrateThrough("identity");
            var dataSource = database.ownerDataSource();
            JpaPropertiesSpikeIT.jpaContext(dataSource).run(context -> {
                assertThat(context).hasNotFailed();
                var factory = context.getBean(EntityManagerFactory.class).unwrap(SessionFactory.class);
                assertThat(factory.getProperties()).containsEntry("hibernate.hbm2ddl.auto", "validate");
                assertThat(factory.getMetamodel().getEntities()).extracting(type -> type.getJavaType().getName())
                        .containsExactlyInAnyOrder(
                                JpaSpikeEntities.UuidSample.class.getName(),
                                JpaSpikeEntities.MoneySample.class.getName(),
                                JpaSpikeEntities.InstantSample.class.getName(),
                                JpaSpikeEntities.IntegerSample.class.getName(),
                                JpaSpikeEntities.BigintIdentitySample.class.getName(),
                                JpaSpikeEntities.JsonbSample.class.getName());

                var jdbc = JdbcClient.create(dataSource);
                // Seed the required package columns without expanding the test-only JPA mapping.
                var packageId = jdbc.sql("""
                        insert into identity.package (name, color, type, min_number_of_users, max_number_of_users, rental)
                        values ('Spike package', '#000000', 'PREPAID', 1, 2, 0.00)
                        returning id
                        """).query(Integer.class).single();

                var price = Money.of("12.50");
                factory.inTransaction(session ->
                        session.find(JpaSpikeEntities.MoneySample.class, packageId).rental = price);

                var stored = jdbc.sql("select rental from identity.package where id = :id")
                        .param("id", packageId).query(BigDecimal.class).single();
                assertThat(stored).isEqualTo(new BigDecimal("12.50"));
                var reloaded = factory.fromTransaction(session ->
                        session.find(JpaSpikeEntities.MoneySample.class, packageId).rental);
                assertThat(reloaded).isEqualTo(price);
            });
        }
    }
}
