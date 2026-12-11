terraform {
  required_version = ">= 1.6.0"
  required_providers {
    local = {
      source  = "hashicorp/local"
      version = "~> 2.5"
    }
  }
}

variable "environment" {
  default = "local-dev"
}

resource "local_file" "vpc_topology" {
  filename = "${path.module}/generated-topology.json"
  content = jsonencode({
    environment   = var.environment
    vpc_cidr      = "10.42.0.0/16"
    public_subnet = "10.42.1.0/24"
    app_subnet    = "10.42.10.0/24"
    data_subnet   = "10.42.20.0/24"
    internet_gw   = false
  })
}
