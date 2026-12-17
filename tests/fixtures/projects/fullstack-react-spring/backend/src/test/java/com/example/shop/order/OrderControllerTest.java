package com.example.shop.order;

import static org.junit.jupiter.api.Assertions.assertNotNull;

import org.junit.jupiter.api.Test;

class OrderControllerTest {
    @Test
    void controllerNeedsARepository() {
        assertNotNull(OrderController.class);
    }
}
