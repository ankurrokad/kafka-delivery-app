# Kafka Connect ships with Kafka. This adds the JDBC sink connector, which includes the Postgres driver.
FROM apache/kafka:4.4.0

ADD --checksum=sha256:8b7c4aac1fbe43cf151f15d25d1f2b16335fb81c9835f327d505771df20c22c3 --chmod=644 \
    https://github.com/Aiven-Open/jdbc-connector-for-apache-kafka/releases/download/v6.13.0/jdbc-connector-for-apache-kafka-6.13.0.tar \
    /tmp/jdbc.tar

USER root
RUN mkdir -p /opt/connect-plugins \
    && tar -xf /tmp/jdbc.tar -C /opt/connect-plugins \
    && rm /tmp/jdbc.tar
USER appuser

COPY worker.properties /etc/connect/worker.properties
CMD ["/opt/kafka/bin/connect-distributed.sh", "/etc/connect/worker.properties"]
