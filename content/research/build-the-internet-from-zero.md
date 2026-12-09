---
title: "Build the internet from zero"
slug: build-the-internet-from-zero
date: 2026-12-09
layout: netstack
dataset: tcp_ip_from_zero
track: field guides
weight: 5
summary: "How the internet actually works, from scratch and in plain English: packets, layers, addresses, TCP, routers and ARP, with a simulator for every idea. Follows the lab arc of Stanford's CS144."
tags: ["networking", "tcp-ip", "fundamentals", "reference"]
---
Every message you send, whether it's a photo, a bank login or a video call, is chopped into small postcards and thrown into a network that loses, shuffles and duplicates them. Something on each end turns that chaos back into a clean, reliable conversation. This guide builds that something from zero, one idea at a time, with a simulator you can break at every step.

It follows the lab arc of Stanford's [CS144: Introduction to Computer Networking](https://cs144.github.io/), where students build their own TCP, network interface and router in C++. You don't need to know any networking to start. Read the parts in order: each one uses only what came before it.
