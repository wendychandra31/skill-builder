FROM eclipse-temurin:21-jre
COPY target/shop.jar /app/shop.jar
USER 1000
ENTRYPOINT ["java", "-jar", "/app/shop.jar"]
