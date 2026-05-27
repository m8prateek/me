package com.mainevent.core.testing;

import io.wcm.testing.mock.aem.junit5.AemContext;
import io.wcm.testing.mock.aem.junit5.AemContextExtension;
import org.apache.sling.testing.mock.sling.ResourceResolverType;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.extension.ExtendWith;

/**
 * Base for all AEM unit tests in this module.
 */
@ExtendWith(AemContextExtension.class)
public abstract class AbstractAemTest {

    protected final AemContext context = new AemContext(ResourceResolverType.JCR_MOCK);

    @BeforeEach
    protected void baseSetUp() {
        context.addModelsForPackage("com.mainevent.core.models");
        setUp();
    }

    /**
     * Override to register additional services, load JSON content, or stub OSGi config.
     */
    protected void setUp() {
        // no-op
    }

    protected AemContext context() {
        return context;
    }
}
