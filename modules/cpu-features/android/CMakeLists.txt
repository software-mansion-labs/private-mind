cmake_minimum_required(VERSION 3.13)

project(pm-cpu-features C)

add_library(pm-cpu-features SHARED src/main/cpp/hwcap.c)
