pipeline {
    agent any

    options {
        timestamps()
        disableConcurrentBuilds()
    }

    environment {
        APP_VERSION = "v1.0.${BUILD_NUMBER}"
        COMPOSE_PROJECT_NAME = 'taskflow-api-devops'
    }

    stages {
        stage('Checkout') {
            steps {
                checkout scm
            }
        }

        stage('Environment Check') {
            steps {
                sh '''
                    echo "APP_VERSION: ${APP_VERSION}"
                    echo "Node.js: $(node -v)"
                    echo "npm: $(npm -v)"
                    echo "Docker: $(docker --version)"
                    echo "Docker Compose: $(docker compose version)"
                '''
            }
        }

        stage('Install') {
            steps {
                sh 'npm ci'
            }
        }

        stage('Test') {
            steps {
                sh 'npm test'
            }
        }

        stage('Build & Deploy') {
            steps {
                sh 'APP_VERSION="${APP_VERSION}" docker compose -p "${COMPOSE_PROJECT_NAME}" up --build -d'
            }
        }

        stage('Health Check') {
            steps {
                sh '''
                    URL="http://host.docker.internal:3000/health"
                    MAX_ATTEMPTS=10
                    SLEEP_SECONDS=3
                    attempt=1

                    while [ "$attempt" -le "$MAX_ATTEMPTS" ]; do
                        echo "Health check attempt ${attempt}/${MAX_ATTEMPTS}: ${URL}"
                        RESPONSE=$(curl -fsS "$URL" 2>/dev/null) && {
                            echo "Health check passed! Response: ${RESPONSE}"
                            exit 0
                        }
                        if [ "$attempt" -eq "$MAX_ATTEMPTS" ]; then
                            echo "Health check failed after ${MAX_ATTEMPTS} attempts."
                            exit 1
                        fi
                        sleep "$SLEEP_SECONDS"
                        attempt=$((attempt + 1))
                    done
                '''
            }
        }
    }

    post {
        success {
            echo "SUCCESS: TaskFlow API ${env.APP_VERSION} (build #${env.BUILD_NUMBER}) deployed and verified!"
            // TODO: Add Discord/Slack webhook notification on success
        }
        failure {
            echo "FAILURE: TaskFlow API ${env.APP_VERSION} (build #${env.BUILD_NUMBER}) pipeline failed. Check build logs."
            // TODO: Add Discord/Slack webhook notification on failure
        }
    }
}
