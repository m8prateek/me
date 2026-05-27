package com.mainevent.core.models;

import org.apache.sling.api.SlingHttpServletRequest;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.models.annotations.DefaultInjectionStrategy;
import org.apache.sling.models.annotations.Model;
import org.apache.sling.models.annotations.injectorspecific.OSGiService;
import org.apache.sling.models.annotations.injectorspecific.ValueMapValue;

import com.mainevent.core.services.GreetingService;

/**
 * Exposes a greeting built from the dialog's {@code name} property.
 */
@Model(
    adaptables = { Resource.class, SlingHttpServletRequest.class },
    defaultInjectionStrategy = DefaultInjectionStrategy.OPTIONAL
)
public class GreetingModel {

    @ValueMapValue
    private String name;

    @OSGiService
    private GreetingService greetingService;

    public String getGreeting() {
        return greetingService.greet(name != null ? name : "world");
    }
}
