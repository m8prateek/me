package com.mainevent.core.services.impl;

import org.osgi.service.component.annotations.Component;

import com.mainevent.core.services.GreetingService;

/**
 * Default greeting implementation.
 */
@Component(service = GreetingService.class, immediate = true)
public class GreetingServiceImpl implements GreetingService {

    @Override
    public String greet(final String name) {
        return "Hello, " + name + "!";
    }
}
