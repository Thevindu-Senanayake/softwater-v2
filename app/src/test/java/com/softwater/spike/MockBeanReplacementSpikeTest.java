package com.softwater.spike;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@SpringJUnitConfig(MockBeanReplacementSpikeTest.ProbeConfiguration.class)
class MockBeanReplacementSpikeTest {
    @MockitoBean(enforceOverride = true)
    private Probe mockedProbe;

    @MockitoSpyBean
    private Probe spiedProbe;

    @Autowired
    private ApplicationContext context;

    @Test
    void replacesAnExistingBeanWithMockitoBean() {
        when(mockedProbe.value()).thenReturn("mocked");

        assertThat(context.getBean("mockedProbe", Probe.class)).isSameAs(mockedProbe);
        assertThat(mockedProbe.value()).isEqualTo("mocked");
        verify(mockedProbe).value();
    }

    @Test
    void wrapsAnExistingBeanWithMockitoSpyBean() {
        assertThat(context.getBean("spiedProbe", Probe.class)).isSameAs(spiedProbe);
        assertThat(spiedProbe.value()).isEqualTo("original");
        verify(spiedProbe).value();

        doReturn("stubbed").when(spiedProbe).value();
        assertThat(spiedProbe.value()).isEqualTo("stubbed");
    }

    @Configuration(proxyBeanMethods = false)
    static class ProbeConfiguration {
        @Bean
        Probe mockedProbe() {
            return new Probe();
        }

        @Bean
        Probe spiedProbe() {
            return new Probe();
        }
    }

    static class Probe {
        String value() {
            return "original";
        }
    }
}
