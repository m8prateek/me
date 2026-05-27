package com.mainevent.core.models;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;

import com.mainevent.core.services.GreetingService;
import com.mainevent.core.testing.AbstractAemTest;
import org.apache.sling.api.resource.Resource;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class GreetingModelTest extends AbstractAemTest {

    private static final String CONTENT_PATH = "/content/mainevent/greeting";

    @Mock
    private GreetingService greetingService;

    @Override
    protected void setUp() {
        context.load().json(
            "/com/mainevent/core/models/GreetingModelTest.json",
            CONTENT_PATH);
        context.registerService(GreetingService.class, greetingService);
    }

    @BeforeEach
    void stubService() {
        when(greetingService.greet(eq("Adobe"))).thenReturn("Hello, Adobe!");
        when(greetingService.greet(eq("world"))).thenReturn("Hello, world!");
    }

    @Test
    void adaptsFromResource() {
        Resource resource = context.resourceResolver().getResource(CONTENT_PATH);
        GreetingModel model = resource.adaptTo(GreetingModel.class);

        assertEquals("Hello, Adobe!", model.getGreeting());
    }

    @Test
    void adaptsFromRequest() {
        context.currentResource(CONTENT_PATH);
        GreetingModel model = context.request().adaptTo(GreetingModel.class);

        assertEquals("Hello, Adobe!", model.getGreeting());
    }

    @Test
    void fallsBackWhenNameMissing() {
        context.create().resource(
            "/content/mainevent/empty",
            "sling:resourceType", "mainevent/components/greeting");

        GreetingModel model = context.resourceResolver()
            .getResource("/content/mainevent/empty")
            .adaptTo(GreetingModel.class);

        assertEquals("Hello, world!", model.getGreeting());
    }
}
