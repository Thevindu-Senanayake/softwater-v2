package com.softwater.spike;

import jakarta.persistence.EntityManagerFactory;
import org.hibernate.SessionFactory;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.hibernate.autoconfigure.HibernateJpaAutoConfiguration;
import org.springframework.boot.persistence.autoconfigure.EntityScan;
import org.springframework.boot.test.context.runner.WebApplicationContextRunner;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.orm.jpa.support.OpenEntityManagerInViewFilter;
import org.springframework.orm.jpa.support.OpenEntityManagerInViewInterceptor;

import javax.sql.DataSource;
import java.nio.file.Path;
import java.util.TimeZone;

import static org.assertj.core.api.Assertions.assertThat;

class JpaPropertiesSpikeIT {
    @TempDir
    Path migrations;

    @Test
    void bindsOpenInViewJdbcTimeZoneAndSecondLevelCacheProperties() throws Exception {
        try (var database = new SpikePostgres(migrations)) {
            database.migrateThrough("identity");
            jpaContext(database.ownerDataSource()).run(context -> {
                assertThat(context).hasNotFailed()
                        .doesNotHaveBean(OpenEntityManagerInViewInterceptor.class)
                        .doesNotHaveBean(OpenEntityManagerInViewFilter.class);
                var environment = context.getEnvironment();
                assertThat(environment.getProperty("spring.jpa.open-in-view", Boolean.class)).isFalse();
                assertThat(environment.getProperty("spring.jpa.properties.hibernate.jdbc.time_zone"))
                        .isEqualTo("UTC");
                assertThat(environment.getProperty(
                        "spring.jpa.properties.hibernate.cache.use_second_level_cache", Boolean.class)).isFalse();

                var factory = context.getBean(EntityManagerFactory.class).unwrap(SessionFactory.class);
                assertThat(factory.getSessionFactoryOptions().getJdbcTimeZone())
                        .isEqualTo(TimeZone.getTimeZone("UTC"));
                assertThat(factory.getSessionFactoryOptions().isSecondLevelCacheEnabled()).isFalse();
            });
        }
    }

    static WebApplicationContextRunner jpaContext(DataSource dataSource) {
        return new WebApplicationContextRunner()
                .withConfiguration(AutoConfigurations.of(HibernateJpaAutoConfiguration.class))
                .withUserConfiguration(EntityMapping.class)
                .withBean(DataSource.class, () -> dataSource)
                .withPropertyValues(
                        "spring.flyway.enabled=false",
                        "spring.jpa.hibernate.ddl-auto=validate",
                        "spring.jpa.open-in-view=false",
                        "spring.jpa.properties.hibernate.jdbc.time_zone=UTC",
                        "spring.jpa.properties.hibernate.cache.use_second_level_cache=false");
    }

    @TestConfiguration(proxyBeanMethods = false)
    @EntityScan(basePackageClasses = JpaSpikeEntities.class)
    static class EntityMapping {}
}
