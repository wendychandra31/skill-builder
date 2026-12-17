terraform {
  required_providers {
    aws = { source = "hashicorp/aws", version = "~> 5.80" }
  }
}

provider "aws" {
  region = "eu-west-1"
}

resource "aws_ecs_cluster" "assistant" {
  name = "support-assistant"
}

resource "aws_ecs_service" "api" {
  name          = "support-assistant-api"
  cluster       = aws_ecs_cluster.assistant.id
  desired_count = 2
}
