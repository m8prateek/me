package com.mainevent.core.services;

/**
 * Produces a greeting for a given name.
 */
public interface GreetingService {

    /**
     * @param name the name to greet
     * @return the formatted greeting
     */
    String greet(String name);
}
